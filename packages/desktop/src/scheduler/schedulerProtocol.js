// scheduler(utilityProcess) ↔ control message protocol of main. Both ends are on the Electron side, go parentPort.postMessage.
// Different from host↔main's CronRun/CronRunResult (see @pixcode/shared channels + validation):
// This layer is the private channel between main and the "resident cron scheduler process"; after main receives the dispatch request, it translates it into CronRun and forwards it to the host.
export {};
//# sourceMappingURL=schedulerProtocol.js.map
