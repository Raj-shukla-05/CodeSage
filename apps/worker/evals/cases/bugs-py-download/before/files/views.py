import os

from flask import Blueprint, abort, send_file

from files.auth import login_required

bp = Blueprint("files", __name__)
UPLOAD_DIR = "/srv/app/uploads"


@bp.get("/files")
@login_required
def list_files():
    return {"files": sorted(os.listdir(UPLOAD_DIR))}
