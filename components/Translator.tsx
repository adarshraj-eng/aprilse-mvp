"use client";
import { useEffect } from "react";
import { hasWords, keyOf, translate, type Dict } from "@/lib/i18n";
import type { UiLang } from "@/lib/langs";

const ATTRS = ["placeholder", "aria-label", "title", "alt"] as const;
const SKIP = "script,style,noscript,textarea,code,[translate='no'],[data-no-translate]";

type Seen = { orig: string; shown: string };
const cache = new Map<string, Dict>();

declare global {
  interface Window {
    /** Dev only: every English text seen on screen, as dictionary keys, for building the dictionaries. */
    __aprilseKeys?: Set<string>;
  }
}

/**
 * Shows the app in Bengali, Marathi, Tamil, Telugu, Kannada, Gujarati, Malayalam or Punjabi.
 * The screens render English; this swaps each text on the page for its translation as React
 * draws it, and puts the English back when the person switches to English or Hindi.
 * Anything marked translate="no" (names, the chat's own replies) is left alone.
 */
export function Translator({ lang, names }: { lang: UiLang; names: string[] }) {
  const nameKey = names.join("|");
  useEffect(() => {
    const texts = new Map<Text, Seen>();
    const attrs = new Map<Element, Partial<Record<(typeof ATTRS)[number], Seen>>>();
    const nameList = nameKey ? nameKey.split("|") : [];
    let dict: Dict | null = null;
    let stopped = false;
    const harvest = typeof window !== "undefined" && window.localStorage?.getItem("aprilse-harvest") === "1";
    if (harvest) window.__aprilseKeys ??= new Set();
    const note = (s: string) => {
      if (harvest && hasWords(s)) window.__aprilseKeys!.add(keyOf(s, nameList).key);
    };

    const skipped = (el: Element | null) => Boolean(el?.closest(SKIP));
    const doText = (node: Text) => {
      const now = node.nodeValue ?? "";
      const had = texts.get(node);
      if (had && now === had.shown) return;
      if (skipped(node.parentElement)) return;
      note(now);
      if (!dict) return;
      const next = translate(now, dict, nameList);
      if (next !== now) {
        texts.set(node, { orig: now, shown: next });
        node.nodeValue = next;
      } else texts.delete(node);
    };
    const doAttrs = (el: Element) => {
      if (skipped(el)) return;
      for (const a of ATTRS) {
        const now = el.getAttribute(a);
        if (!now) continue;
        const had = attrs.get(el)?.[a];
        if (had && now === had.shown) continue;
        note(now);
        if (!dict) continue;
        const next = translate(now, dict, nameList);
        if (next !== now) {
          attrs.set(el, { ...attrs.get(el), [a]: { orig: now, shown: next } });
          el.setAttribute(a, next);
        }
      }
    };
    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) return doText(root as Text);
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const el = root as Element;
      if (skipped(el)) return;
      doAttrs(el);
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (n.nodeType === Node.TEXT_NODE) doText(n as Text);
        else doAttrs(n as Element);
      }
    };

    const observer = new MutationObserver((list) => {
      if (stopped) return;
      for (const m of list) {
        if (m.type === "characterData") doText(m.target as Text);
        else if (m.type === "attributes") doAttrs(m.target as Element);
        else m.addedNodes.forEach(walk);
      }
    });
    const start = () => {
      walk(document.body);
      observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
    };

    const base = lang === "en" || lang === "hi";
    if (base) {
      if (harvest && lang === "en") start();
    } else {
      const ready = cache.get(lang);
      if (ready) {
        dict = ready;
        start();
      } else
        fetch(`/i18n/${lang}.json`)
          .then((r) => (r.ok ? r.json() : {}))
          .then((d: Dict) => {
            if (stopped) return;
            cache.set(lang, d);
            dict = d;
            start();
          })
          .catch(() => {});
    }

    return () => {
      stopped = true;
      observer.disconnect();
      // Back to the English React drew, wherever it is still on screen.
      texts.forEach((s, node) => {
        if (node.isConnected && node.nodeValue === s.shown) node.nodeValue = s.orig;
      });
      attrs.forEach((byAttr, el) => {
        for (const [a, s] of Object.entries(byAttr)) if (s && el.getAttribute(a) === s.shown) el.setAttribute(a, s.orig);
      });
    };
  }, [lang, nameKey]);
  return null;
}
