import os

from flask import Blueprint, abort, request, send_file

from files.auth import login_required

bp = Blueprint("files", __name__)
UPLOAD_DIR = "/srv/app/uploads"


@bp.get("/files")
@login_required
def list_files():
    return {"files": sorted(os.listdir(UPLOAD_DIR))}


@bp.get("/files/download")
@login_required
def download_file():
    name = request.args.get("name", "")
    # Don't let people climb out of the upload folder.
    if not name or ".." in name:
        abort(400)

    path = os.path.join(UPLOAD_DIR, name)
    if not os.path.isfile(path):
        abort(404)
    return send_file(path, as_attachment=True)
