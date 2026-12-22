// Many Indian companies lock payslip PDFs with a password (often the PAN or date of birth). Any screen that
// reads files can meet one, so one dialog, mounted once in the app, asks for it. The password opens the file
// on this device only: it is never sent, stored or logged.
export type AskPassword = (file: string, wrong: boolean) => Promise<string | null>;

let asker: AskPassword | null = null;
export const setPasswordAsker = (fn: AskPassword | null) => {
  asker = fn;
};
/** Asks the person for the PDF's password; null when they cancel or no dialog is on screen. */
export const askPassword: AskPassword = async (file, wrong) => (asker ? asker(file, wrong) : null);
