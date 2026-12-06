import { Share } from 'react-native';
import { WEB_URL } from '../config';

/** Share a product or aisle via the native share sheet. */
export async function shareLink(title: string, path: string): Promise<void> {
  const url = `${WEB_URL}${path}`;
  try {
    await Share.share({ title, message: `${title} on Bingoor\n${url}`, url }, { dialogTitle: `Share ${title}` });
  } catch {
    /* the customer closed the sheet */
  }
}
