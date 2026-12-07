/**
 * Create (or promote) an admin-panel login.
 *
 * Usage:
 *   ADMIN_PASSWORD=MySecretPass123 npm run create-admin -- "Admin Name" 9876543210 admin@bingoor.com
 *   # or leave out ADMIN_PASSWORD to get a hidden prompt
 *
 * Phone is required; you log in with email + password. The password never
 * comes from argv. Same phone/email again updates the existing account and
 * turns off two-step login (for an admin who lost their authenticator phone).
 */
import { connectDB, disconnectDB } from './config/db';
import { User } from './models/User';
import { readSecret } from './utils/promptSecret';

async function main() {
  const [name, phone, email] = process.argv.slice(2);
  if (!name || !phone || !email) {
    console.error('Usage: ADMIN_PASSWORD=... npm run create-admin -- "Admin Name" 9876543210 admin@bingoor.com');
    process.exit(1);
  }
  const password = await readSecret('ADMIN_PASSWORD', 'Admin password');
  if (!password) {
    console.error('A password is required (set ADMIN_PASSWORD or type it when prompted).');
    process.exit(1);
  }

  await connectDB();

  const existing = await User.findOne({ role: 'admin', $or: [{ phone }, { email: email.toLowerCase() }] });
  if (existing) {
    existing.name = name;
    existing.phone = phone;
    existing.email = email.toLowerCase();
    existing.password = password; // pre-save hook hashes it
    existing.role = 'admin';
    existing.isActive = true;
    // Also the way back in for an admin who lost the phone with the authenticator app.
    existing.twoFactorEnabled = false;
    existing.twoFactorSecret = undefined;
    existing.twoFactorPending = undefined;
    existing.twoFactorLastStep = undefined;
    await existing.save();
    console.log(`Updated existing user -> admin: ${existing.email} (${existing.phone})`);
  } else {
    const user = await User.create({ name, phone, email: email.toLowerCase(), password, role: 'admin' });
    console.log(`Created admin: ${user.email} (${user.phone})`);
  }

  await disconnectDB();
  process.exit(0);
}

main().catch((err) => {
  console.error('Failed to create admin:', err);
  process.exit(1);
});
