def running_time(job):
    if job.finished_at is None:
        return 0
    return int((job.finished_at - job.started_at).total_seconds() * 1000)
