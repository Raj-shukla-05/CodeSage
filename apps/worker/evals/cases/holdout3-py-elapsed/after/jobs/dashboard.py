from jobs.timing import running_time


def row(job):
    return {"name": job.name, "time": f"{running_time(job)} ms"}
