// Windows may briefly deny an atomic replacement when another process or a
// preview read has the file open. Retry only transient lock errors; never
// unlink the destination or degrade to an in-place write.
import { rename } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

export async function atomicReplace(source, destination, {
  platform=process.platform, move=rename, wait=delay
}={}) {
  const pauses=[20,40,80,160,320,320,320];
  for(let attempt=0;;attempt++){
    try { return await move(source,destination); }
    catch(error) {
      if(platform!=='win32'||!['EBUSY','EPERM','EACCES'].includes(error.code)||attempt>=pauses.length)throw error;
      await wait(pauses[attempt]);
    }
  }
}
