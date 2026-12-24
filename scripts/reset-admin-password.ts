// Gives a staff account (kaonashi_sysmaster by default) a new temporary password when nobody can sign in.
// Step-by-step guide: docs/RESTABLECER_ADMIN.md.
//
// Against production (from your own computer; DATABASE_URL typed only in this terminal, never in a file or chat):
//   see docs/RESTABLECER_ADMIN.md, then:  npm run reset:admin
// Against the local database (.data/pglite, or PGLITE_DIR):
//   npm run reset:admin -- --local
// Another account:
//   npm run reset:admin -- itamae_lead
//
// What it does: sets a random temporary password (shown once, here), forces a change on the next sign-in,
// closes the account's open sessions, lifts the account's sign-in lockout and writes it to the audit log.
// It touches nothing else: it does not seed, migrate or read any other data. It never prints DATABASE_URL.
import { getDb } from '../src/server/db';
import { Store } from '../src/server/store';
import { resetStaffPassword, redactConnection, StaffUserNotFound } from '../src/server/staff-password-reset';

const args = process.argv.slice(2);
const local = args.includes('--local');
const username = args.find((a) => !a.startsWith('--')) || 'kaonashi_sysmaster';

if (local) {
  // The local database only: ignore any DATABASE_URL in this terminal.
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
} else if (!process.env.DATABASE_URL) {
  console.error('Falta DATABASE_URL en esta terminal. Mira docs/RESTABLECER_ADMIN.md (o usa --local para la base local).');
  process.exit(1);
}

try {
  const store = new Store(getDb);
  const { username: account, temporary } = await resetStaffPassword(store, username);
  console.log('');
  console.log(`Listo. Contraseña temporal de ${account}${local ? ' (base local)' : ''}:`);
  console.log('');
  console.log(`    ${temporary}`);
  console.log('');
  console.log('Úsala una sola vez en /login: la app te pedirá crear una nueva. No la compartas ni la guardes.');
  process.exit(0);
} catch (err: any) {
  if (err instanceof StaffUserNotFound) {
    console.error(`${err.message} ¿Es la base correcta?`);
  } else {
    // Connection failures from the Neon driver may arrive as an ErrorEvent without a message of their own.
    const detail = err?.message || err?.error?.message || (err?.type === 'error' ? 'no se pudo conectar con la base de datos' : String(err));
    console.error('No se pudo restablecer la contraseña:', redactConnection(detail));
  }
  process.exit(1);
}
