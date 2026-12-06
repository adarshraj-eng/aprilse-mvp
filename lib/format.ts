const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** ₹1,12,500 style, with a minus sign for negatives. */
export function rupees(n: number): string {
  const sign = n < 0 ? "−" : "";
  return `${sign}₹${inr.format(Math.abs(Math.round(n)))}`;
}

/** ₹13.5L style for salaries. */
export function lakhs(n: number): string {
  const l = n / 1_00_000;
  const text = Number.isInteger(l) ? String(l) : l.toFixed(2).replace(/0$/, "");
  return `₹${text}L`;
}
