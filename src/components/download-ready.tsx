/** The browser inside LINE cannot save files. With this, LINE opens the address outside. */
export const addressFor = (userAgent: string, address: string) =>
  /\bLine\//i.test(userAgent) ? `${address}&openExternalBrowser=1` : address;
const addressHere = (address: string) => addressFor(navigator.userAgent, address);

export const startDownload = (address: string) => window.location.assign(addressHere(address));

/** Says that the file is on its way, with a link for when it is not. */
export const DownloadReady = ({ what, address }: { what: string; address: string }) => (
  <p role="status" className="mt-3">
    กำลังโหลด{what} ถ้าไฟล์ไม่ขึ้น{" "}
    <a href={addressHere(address)} className="font-semibold text-brand underline">
      แตะที่นี่เพื่อโหลดอีกครั้ง
    </a>
  </p>
);
