import { useEffect, useState } from 'react';
import { fetchJob, type Job } from '../api/jobs';

const POLL_MS = 3000;

export function JobStatus({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<Job | null>(null);

  useEffect(() => {
    const load = () => fetchJob(jobId).then(setJob).catch(() => setJob(null));
    load();
    setInterval(load, POLL_MS);
  }, [jobId]);

  if (!job) return <p>Loading</p>;
  return <p>{job.name}: {job.state}</p>;
}
