/**
 * One-off: give old products a default sortCode so the { sortCode, name } sort works.
 * Used to run on every boot and slowed down health checks.
 *
 * npm run migrate:sort-code
 */
import { connectDB, disconnectDB } from '../config/db';
import { Product } from '../models/Product';

async function main() {
  await connectDB();
  const res = await Product.updateMany({ sortCode: { $exists: false } }, { $set: { sortCode: 1_000_000 } });
  console.log(`sortCode backfill: matched ${res.matchedCount}, updated ${res.modifiedCount}`);
  await disconnectDB();
}

main().catch((err) => {
  console.error('sortCode backfill failed:', err);
  process.exit(1);
});
