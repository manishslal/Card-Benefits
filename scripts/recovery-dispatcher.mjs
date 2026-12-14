import { pathToFileURL } from 'node:url';
import { dispatchRecovery } from '../services/recovery-dispatcher/index.mjs';

export { dispatchRecovery };

// Compatibility entry point for local checks. Railway's scheduled service
// runs the isolated package directly. Railway settings must still be verified.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  dispatchRecovery().then(result => console.log(`Recovery worker processed ${result.processed} jobs`)).catch(() => { console.error('Recovery dispatcher failed'); process.exitCode = 1; });
}
