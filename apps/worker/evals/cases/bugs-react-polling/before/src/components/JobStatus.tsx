import { useEffect, useState } from 'react';
import { fetchJob, type Job } from '../api/jobs';

export function JobStatus({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<Job | null>(null);

  useEffect(() => {
    fetchJob(jobId).then(setJob).catch(() => setJob(null));
  }, [jobId]);

  if (!job) return <p>Loading</p>;
  return <p>{job.name}: {job.state}</p>;
}
