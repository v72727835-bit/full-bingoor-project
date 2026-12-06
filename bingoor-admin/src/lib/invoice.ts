import { InvoiceLinks } from '../api/admin';

/** Open a bill in a new tab. Tab opens first so the popup blocker allows it. */
export async function openBill(getLinks: () => Promise<InvoiceLinks>, format: 'a4' | 'pos'): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const links = await getLinks();
    const url = links[format];
    if (tab) tab.location.href = url;
    else window.location.href = url;
  } catch (e) {
    tab?.close();
    throw e;
  }
}
