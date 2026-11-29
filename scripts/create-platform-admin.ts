// Creates a superadmin account for the platform panel (/superadmin in the frontend), or gives
// an existing one a new password (which also signs it out everywhere and unblocks it):
//
//   npm run platform:admin -- <username> <password> [name]
//
// Needs DATABASE_URL (.env). The panel itself has no sign-up, so this is how the first
// superadmin comes to exist.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import argon2 from 'argon2';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../src/common/utils/password.js';
import {
  USERNAME_PATTERN,
  USERNAME_RULE,
} from '../src/common/utils/username.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const [rawUsername, password, ...nameParts] = process.argv.slice(2);
if (!rawUsername || !password) {
  fail('Usage: npm run platform:admin -- <username> <password> [name]');
}
const username = rawUsername.trim().toLowerCase();
if (!USERNAME_PATTERN.test(username)) fail(`Username: ${USERNAME_RULE}.`);
if (
  password.length < PASSWORD_MIN_LENGTH ||
  password.length > PASSWORD_MAX_LENGTH
) {
  fail(
    `The password must be ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters.`,
  );
}
const name = nameParts.join(' ').trim();
if (!process.env.DATABASE_URL)
  fail('DATABASE_URL is not set (see .env.example).');

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

try {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const existing = await prisma.platformAdmin.findUnique({
    where: { username },
  });
  await prisma.platformAdmin.upsert({
    where: { username },
    create: { username, name: name || username, passwordHash },
    update: {
      passwordHash,
      isActive: true,
      tokensValidAfter: new Date(),
      ...(name ? { name } : {}),
    },
  });
  console.log(
    existing
      ? `Superadmin "${username}" has a new password and is signed out everywhere.`
      : `Superadmin "${username}" created. Sign in at /superadmin/login.`,
  );
} finally {
  await prisma.$disconnect();
}
