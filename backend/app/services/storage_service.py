import os
import tempfile
from pathlib import Path, PurePosixPath

from ..config import get_settings

ALLOWED_TYPES={"pdf","docx","pptx","txt","md"}


def storage_root() -> Path:
    configured = get_settings().local_storage_dir
    if not configured.is_absolute():
        configured = Path(__file__).resolve().parents[2] / configured
    return configured.resolve()


def resolve_storage_path(path: str) -> Path:
    relative = PurePosixPath(path)
    if relative.is_absolute() or not relative.parts or ".." in relative.parts or "\\" in path:
        raise ValueError("Invalid local storage path.")
    root = storage_root()
    resolved = root.joinpath(*relative.parts).resolve()
    try:
        resolved.relative_to(root)
    except ValueError as exc:
        raise ValueError("Invalid local storage path.") from exc
    return resolved


def upload(path: str, data: bytes) -> str:
    target = resolve_storage_path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = None
    try:
        with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as temporary:
            temporary_path = Path(temporary.name)
            temporary.write(data)
        os.replace(temporary_path, target)
    except OSError:
        if temporary_path is not None:
            try:
                temporary_path.unlink()
            except FileNotFoundError:
                pass
        raise
    return str(PurePosixPath(path))


def delete(path: str | None) -> None:
    if not path:
        return
    target = resolve_storage_path(path)
    try:
        target.unlink()
    except FileNotFoundError:
        pass


def local_file(path: str) -> Path:
    target = resolve_storage_path(path)
    if not target.is_file():
        raise FileNotFoundError("Stored file does not exist.")
    return target
