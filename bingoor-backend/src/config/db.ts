import mongoose from 'mongoose';
import { env } from './env';

mongoose.set('strictQuery', true);

export async function connectDB(): Promise<void> {
  // bigger pool so concurrent requests don't queue on 5 sockets
  await mongoose.connect(env.MONGO_URI, { maxPoolSize: 50, minPoolSize: 5 });
  // phone/email are unique per role now, not globally (see models/User.ts)
  for (const name of ['phone_1', 'email_1']) {
    try {
      await mongoose.connection.collection('users').dropIndex(name);
      console.log(`Dropped old users index ${name}`);
    } catch {
      /* already gone */
    }
  }
  console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}
