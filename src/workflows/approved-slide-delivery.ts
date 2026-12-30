import { sleep } from "workflow";
import { wakeSlideQueue } from "@/app/worship/announcements/slide-queue-worker";
import type { QueueLane } from "@/app/worship/announcements/slide-queue-worker";

async function checkJob(lane: QueueLane,id: string) {
  "use step";
  // Results are a small status enum only. Secrets are read inside this step.
  return wakeSlideQueue(lane,id);
}

export async function finishApprovedSlideDelivery(lane: QueueLane,id: string) {
  "use workflow";
  // 30 checks (15 min) at 30 seconds, then at one minute; at most 375
  // checks over the original six-hour job lifetime. No idle/global polling.
  for(let i=0;i<375;i++){
    const status=await checkJob(lane,id);
    if(status!=="wait")return status;
    await sleep(i<30?"30s":"1m");
  }
  return "timeout";
}
