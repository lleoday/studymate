"""
StudyMate REST API Backend (Flask + flask-cors).

Uses in-memory Python data structures from data.py (no database).
"""

from datetime import datetime
import os
import socket
from flask import Flask, jsonify, request
from flask_cors import CORS

import data

app = Flask(__name__)
CORS(app)

VALID_REMINDER_TYPES = {"H-1", "H-3_jam"}
VALID_TASK_STATUSES = {"Baru", "Proses", "Selesai", "pending", "in_progress", "completed"}
COMPLETED_STATUSES = {"selesai", "completed"}


# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------

def _error(message: str, status_code: int = 400):
    return jsonify({"error": message}), status_code


def _find_by_id(collection: list[dict], item_id: int) -> dict | None:
    return next((item for item in collection if item["id"] == item_id), None)


def _sanitize_user(user: dict) -> dict:
    return {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"],
    }


def _is_completed(status: str) -> bool:
    return str(status).strip().lower() in COMPLETED_STATUSES


def _parse_deadline(deadline_str: str) -> datetime | None:
    if not isinstance(deadline_str, str):
        return None
    cleaned = deadline_str.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1]
    for fmt in ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            return datetime.strptime(cleaned, fmt)
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(cleaned)
    except ValueError:
        return None


def _compute_deadline_meta(deadline_str: str, status: str) -> dict:
    dt = _parse_deadline(deadline_str)
    if dt is None:
        return {
            "hours_remaining": None,
            "is_overdue": False,
            "is_due_24h": False,
            "is_due_3h": False,
            "urgency": "normal",
        }

    now = datetime.now()
    diff_hours = (dt - now).total_seconds() / 3600.0
    completed = _is_completed(status)
    is_overdue = (not completed) and diff_hours < 0
    is_due_24h = (not completed) and (0 <= diff_hours <= 24)
    is_due_3h = (not completed) and (0 <= diff_hours <= 3)

    if completed:
        urgency = "completed"
    elif is_overdue:
        urgency = "overdue"
    elif is_due_3h:
        urgency = "critical"
    elif is_due_24h:
        urgency = "urgent"
    else:
        urgency = "normal"

    return {
        "hours_remaining": round(diff_hours, 2),
        "is_overdue": is_overdue,
        "is_due_24h": is_due_24h,
        "is_due_3h": is_due_3h,
        "urgency": urgency,
    }


def _enrich_task(task: dict) -> dict:
    course = _find_by_id(data.courses, task["course_id"])
    task_reminders = [r for r in data.reminders if r["task_id"] == task["id"]]
    meta = _compute_deadline_meta(task["deadline"], task["status"])
    return {
        **task,
        "is_completed": _is_completed(task["status"]),
        "course_name": course["name"] if course else "-",
        "course_code": course["code"] if course else "-",
        "reminders": task_reminders,
        **meta,
    }


def _parse_int(value, field_name: str) -> tuple[int | None, str | None]:
    try:
        return int(value), None
    except (TypeError, ValueError):
        return None, f"Field '{field_name}' harus berupa angka."


def _create_user_record(payload: dict) -> tuple[dict | None, tuple | None]:
    name = str(payload.get("name", "")).strip()
    email = str(payload.get("email", "")).strip().lower()
    password = str(payload.get("password", "")).strip()

    if not name or not email or not password:
        return None, _error("Field 'name', 'email', dan 'password' wajib diisi.", 400)

    if any(u["email"].lower() == email for u in data.users):
        return None, _error("Email sudah terdaftar.", 409)

    new_user = {
        "id": data.get_next_id(data.users),
        "name": name,
        "email": email,
        "password": password,
    }
    data.users.append(new_user)
    return new_user, None


def _delete_task_and_reminders(task_id: int) -> None:
    data.tasks[:] = [t for t in data.tasks if t["id"] != task_id]
    data.reminders[:] = [r for r in data.reminders if r["task_id"] != task_id]


# ---------------------------------------------------------------------------
# Health / Root
# ---------------------------------------------------------------------------

@app.get("/")
@app.get("/api/health")
def health_check():
    return jsonify({
        "service": "StudyMate API",
        "status": "ok",
        "instance": socket.gethostname(),
        "timestamp": datetime.now().isoformat(timespec="seconds"),
    }), 200


# ---------------------------------------------------------------------------
# Auth Endpoints
# ---------------------------------------------------------------------------

@app.post("/api/register")
def register():
    payload = request.get_json(silent=True) or {}
    new_user, err = _create_user_record(payload)
    if err:
        return err
    return jsonify({
        "message": "Registrasi berhasil.",
        "user": _sanitize_user(new_user),
    }), 201


@app.post("/api/login")
def login():
    payload = request.get_json(silent=True) or {}
    email = str(payload.get("email", "")).strip().lower()
    password = str(payload.get("password", "")).strip()

    if not email or not password:
        return _error("Email dan password wajib diisi.", 400)

    user = next(
        (u for u in data.users if u["email"].lower() == email and u["password"] == password),
        None,
    )
    if not user:
        return _error("Email atau password salah.", 401)

    return jsonify({
        "message": "Login berhasil.",
        "user": _sanitize_user(user),
    }), 200


# ---------------------------------------------------------------------------
# User CRUD
# ---------------------------------------------------------------------------

@app.get("/api/users")
def get_users():
    return jsonify([_sanitize_user(u) for u in data.users]), 200


@app.get("/api/users/<int:uid>")
def get_user(uid: int):
    user = _find_by_id(data.users, uid)
    if not user:
        return _error("User tidak ditemukan.", 404)
    return jsonify(_sanitize_user(user)), 200


@app.post("/api/users")
def create_user():
    payload = request.get_json(silent=True) or {}
    new_user, err = _create_user_record(payload)
    if err:
        return err
    return jsonify(_sanitize_user(new_user)), 201


@app.put("/api/users/<int:uid>")
def update_user(uid: int):
    user = _find_by_id(data.users, uid)
    if not user:
        return _error("User tidak ditemukan.", 404)

    payload = request.get_json(silent=True) or {}
    if "name" in payload:
        name = str(payload["name"]).strip()
        if not name:
            return _error("Field 'name' tidak boleh kosong.", 400)
        user["name"] = name

    if "email" in payload:
        email = str(payload["email"]).strip().lower()
        if not email:
            return _error("Field 'email' tidak boleh kosong.", 400)
        if any(u["email"].lower() == email and u["id"] != uid for u in data.users):
            return _error("Email sudah digunakan user lain.", 409)
        user["email"] = email

    if "password" in payload and str(payload["password"]).strip():
        user["password"] = str(payload["password"]).strip()

    return jsonify({
        "message": "Profil user berhasil diperbarui.",
        "user": _sanitize_user(user),
    }), 200


@app.delete("/api/users/<int:uid>")
def delete_user(uid: int):
    user = _find_by_id(data.users, uid)
    if not user:
        return _error("User tidak ditemukan.", 404)

    user_task_ids = {t["id"] for t in data.tasks if t["user_id"] == uid}
    data.reminders[:] = [r for r in data.reminders if r["task_id"] not in user_task_ids]
    data.tasks[:] = [t for t in data.tasks if t["user_id"] != uid]
    data.courses[:] = [c for c in data.courses if c["user_id"] != uid]
    data.users[:] = [u for u in data.users if u["id"] != uid]

    return jsonify({"message": "User dan seluruh data terkait berhasil dihapus."}), 200


# ---------------------------------------------------------------------------
# Course CRUD
# ---------------------------------------------------------------------------

@app.get("/api/courses")
def get_courses():
    user_id_param = request.args.get("user_id")
    result = data.courses
    if user_id_param is not None:
        uid, err = _parse_int(user_id_param, "user_id")
        if err:
            return _error(err, 400)
        result = [c for c in result if c["user_id"] == uid]
    return jsonify(result), 200


@app.get("/api/courses/<int:cid>")
def get_course(cid: int):
    course = _find_by_id(data.courses, cid)
    if not course:
        return _error("Mata kuliah tidak ditemukan.", 404)
    return jsonify(course), 200


@app.post("/api/courses")
def create_course():
    payload = request.get_json(silent=True) or {}
    uid, err = _parse_int(payload.get("user_id"), "user_id")
    if err:
        return _error(err, 400)
    if not _find_by_id(data.users, uid):
        return _error("User tidak ditemukan.", 404)

    name = str(payload.get("name", "")).strip()
    code = str(payload.get("code", "")).strip()
    lecturer = str(payload.get("lecturer", "")).strip()

    if not name or not code or not lecturer:
        return _error("Field 'name', 'code', dan 'lecturer' wajib diisi.", 400)

    new_course = {
        "id": data.get_next_id(data.courses),
        "user_id": uid,
        "name": name,
        "code": code,
        "lecturer": lecturer,
    }
    data.courses.append(new_course)
    return jsonify(new_course), 201


@app.put("/api/courses/<int:cid>")
def update_course(cid: int):
    course = _find_by_id(data.courses, cid)
    if not course:
        return _error("Mata kuliah tidak ditemukan.", 404)

    payload = request.get_json(silent=True) or {}
    if "user_id" in payload:
        uid, err = _parse_int(payload["user_id"], "user_id")
        if err:
            return _error(err, 400)
        if not _find_by_id(data.users, uid):
            return _error("User tidak ditemukan.", 404)
        course["user_id"] = uid

    for field in ("name", "code", "lecturer"):
        if field in payload:
            val = str(payload[field]).strip()
            if not val:
                return _error(f"Field '{field}' tidak boleh kosong.", 400)
            course[field] = val

    return jsonify(course), 200


@app.delete("/api/courses/<int:cid>")
def delete_course(cid: int):
    course = _find_by_id(data.courses, cid)
    if not course:
        return _error("Mata kuliah tidak ditemukan.", 404)

    course_task_ids = [t["id"] for t in data.tasks if t["course_id"] == cid]
    for tid in course_task_ids:
        _delete_task_and_reminders(tid)
    data.courses[:] = [c for c in data.courses if c["id"] != cid]

    return jsonify({"message": "Mata kuliah beserta tugas terkait berhasil dihapus."}), 200


# ---------------------------------------------------------------------------
# Task CRUD
# ---------------------------------------------------------------------------

@app.get("/api/tasks")
def get_tasks():
    result = data.tasks
    user_id_param = request.args.get("user_id")
    course_id_param = request.args.get("course_id")
    status_param = request.args.get("status")

    if user_id_param is not None:
        uid, err = _parse_int(user_id_param, "user_id")
        if err:
            return _error(err, 400)
        result = [t for t in result if t["user_id"] == uid]

    if course_id_param is not None:
        cid, err = _parse_int(course_id_param, "course_id")
        if err:
            return _error(err, 400)
        result = [t for t in result if t["course_id"] == cid]

    if status_param is not None:
        normalized = status_param.strip().lower()
        result = [t for t in result if t["status"].strip().lower() == normalized]

    enriched = [_enrich_task(t) for t in result]
    enriched.sort(key=lambda t: t["deadline"])
    return jsonify(enriched), 200


@app.get("/api/tasks/<int:tid>")
def get_task(tid: int):
    task = _find_by_id(data.tasks, tid)
    if not task:
        return _error("Tugas tidak ditemukan.", 404)
    return jsonify(_enrich_task(task)), 200


@app.post("/api/tasks")
def create_task():
    payload = request.get_json(silent=True) or {}
    uid, err = _parse_int(payload.get("user_id"), "user_id")
    if err:
        return _error(err, 400)
    cid, err = _parse_int(payload.get("course_id"), "course_id")
    if err:
        return _error(err, 400)

    if not _find_by_id(data.users, uid):
        return _error("User tidak ditemukan.", 404)
    course = _find_by_id(data.courses, cid)
    if not course:
        return _error("Mata kuliah tidak ditemukan.", 404)

    title = str(payload.get("title", "")).strip()
    deadline = str(payload.get("deadline", "")).strip()
    status = str(payload.get("status", "Baru")).strip() or "Baru"

    if not title or not deadline:
        return _error("Field 'title' dan 'deadline' wajib diisi.", 400)
    if _parse_deadline(deadline) is None:
        return _error("Format 'deadline' tidak valid. Gunakan ISO format (YYYY-MM-DDTHH:MM).", 400)
    if status not in VALID_TASK_STATUSES:
        return _error(f"Status tidak valid. Pilihan: {sorted(VALID_TASK_STATUSES)}", 400)

    new_task = {
        "id": data.get_next_id(data.tasks),
        "user_id": uid,
        "course_id": cid,
        "title": title,
        "deadline": deadline,
        "status": status,
    }
    data.tasks.append(new_task)

    # Opsional: buat reminder otomatis bila dikirim dari form frontend
    reminder_type = payload.get("reminder_type")
    if reminder_type in VALID_REMINDER_TYPES:
        data.reminders.append({
            "id": data.get_next_id(data.reminders),
            "task_id": new_task["id"],
            "type": reminder_type,
            "active": not _is_completed(status),
        })

    return jsonify(_enrich_task(new_task)), 201


@app.put("/api/tasks/<int:tid>")
def update_task(tid: int):
    task = _find_by_id(data.tasks, tid)
    if not task:
        return _error("Tugas tidak ditemukan.", 404)

    payload = request.get_json(silent=True) or {}

    if "user_id" in payload:
        uid, err = _parse_int(payload["user_id"], "user_id")
        if err:
            return _error(err, 400)
        if not _find_by_id(data.users, uid):
            return _error("User tidak ditemukan.", 404)
        task["user_id"] = uid

    if "course_id" in payload:
        cid, err = _parse_int(payload["course_id"], "course_id")
        if err:
            return _error(err, 400)
        if not _find_by_id(data.courses, cid):
            return _error("Mata kuliah tidak ditemukan.", 404)
        task["course_id"] = cid

    if "title" in payload:
        title = str(payload["title"]).strip()
        if not title:
            return _error("Field 'title' tidak boleh kosong.", 400)
        task["title"] = title

    if "deadline" in payload:
        deadline = str(payload["deadline"]).strip()
        if _parse_deadline(deadline) is None:
            return _error("Format 'deadline' tidak valid. Gunakan ISO format (YYYY-MM-DDTHH:MM).", 400)
        task["deadline"] = deadline

    if "status" in payload:
        status = str(payload["status"]).strip()
        if status not in VALID_TASK_STATUSES:
            return _error(f"Status tidak valid. Pilihan: {sorted(VALID_TASK_STATUSES)}", 400)
        task["status"] = status
        if _is_completed(status):
            for reminder in data.reminders:
                if reminder["task_id"] == tid:
                    reminder["active"] = False

    return jsonify(_enrich_task(task)), 200


@app.delete("/api/tasks/<int:tid>")
def delete_task(tid: int):
    task = _find_by_id(data.tasks, tid)
    if not task:
        return _error("Tugas tidak ditemukan.", 404)

    _delete_task_and_reminders(tid)
    return jsonify({"message": "Tugas dan pengingat terkait berhasil dihapus."}), 200


# ---------------------------------------------------------------------------
# Reminder CRUD
# ---------------------------------------------------------------------------

@app.get("/api/reminders")
def get_reminders():
    result = data.reminders
    task_id_param = request.args.get("task_id")
    active_param = request.args.get("active")

    if task_id_param is not None:
        tid, err = _parse_int(task_id_param, "task_id")
        if err:
            return _error(err, 400)
        result = [r for r in result if r["task_id"] == tid]

    if active_param is not None:
        want_active = active_param.strip().lower() in {"true", "1", "yes"}
        result = [r for r in result if r["active"] is want_active]

    return jsonify(result), 200


@app.get("/api/reminders/<int:rid>")
def get_reminder(rid: int):
    reminder = _find_by_id(data.reminders, rid)
    if not reminder:
        return _error("Pengingat tidak ditemukan.", 404)
    return jsonify(reminder), 200


@app.post("/api/reminders")
def create_reminder():
    payload = request.get_json(silent=True) or {}
    tid, err = _parse_int(payload.get("task_id"), "task_id")
    if err:
        return _error(err, 400)

    task = _find_by_id(data.tasks, tid)
    if not task:
        return _error("Tugas tidak ditemukan.", 404)

    rtype = str(payload.get("type", "")).strip()
    if rtype not in VALID_REMINDER_TYPES:
        return _error(f"Field 'type' harus salah satu dari: {sorted(VALID_REMINDER_TYPES)}", 400)

    active = bool(payload.get("active", True))
    if _is_completed(task["status"]):
        active = False

    new_reminder = {
        "id": data.get_next_id(data.reminders),
        "task_id": tid,
        "type": rtype,
        "active": active,
    }
    data.reminders.append(new_reminder)
    return jsonify(new_reminder), 201


@app.put("/api/reminders/<int:rid>")
def update_reminder(rid: int):
    reminder = _find_by_id(data.reminders, rid)
    if not reminder:
        return _error("Pengingat tidak ditemukan.", 404)

    payload = request.get_json(silent=True) or {}

    if "task_id" in payload:
        tid, err = _parse_int(payload["task_id"], "task_id")
        if err:
            return _error(err, 400)
        if not _find_by_id(data.tasks, tid):
            return _error("Tugas tidak ditemukan.", 404)
        reminder["task_id"] = tid

    if "type" in payload:
        rtype = str(payload["type"]).strip()
        if rtype not in VALID_REMINDER_TYPES:
            return _error(f"Field 'type' harus salah satu dari: {sorted(VALID_REMINDER_TYPES)}", 400)
        reminder["type"] = rtype

    if "active" in payload:
        reminder["active"] = bool(payload["active"])

    return jsonify(reminder), 200


@app.delete("/api/reminders/<int:rid>")
def delete_reminder(rid: int):
    reminder = _find_by_id(data.reminders, rid)
    if not reminder:
        return _error("Pengingat tidak ditemukan.", 404)

    data.reminders[:] = [r for r in data.reminders if r["id"] != rid]
    return jsonify({"message": "Pengingat berhasil dihapus."}), 200


# ---------------------------------------------------------------------------
# Multi-Entity Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/users/<int:uid>/tasks-by-course")
def get_user_tasks_by_course(uid: int):
    """User + Course + Task: mengelompokkan seluruh tugas user per mata kuliah."""
    user = _find_by_id(data.users, uid)
    if not user:
        return _error("User tidak ditemukan.", 404)

    user_courses = [c for c in data.courses if c["user_id"] == uid]
    user_tasks = [t for t in data.tasks if t["user_id"] == uid]

    grouped = []
    for course in user_courses:
        course_tasks = [_enrich_task(t) for t in user_tasks if t["course_id"] == course["id"]]
        course_tasks.sort(key=lambda t: t["deadline"])
        pending_count = sum(1 for t in course_tasks if not t["is_completed"])
        grouped.append({
            **course,
            "total_tasks": len(course_tasks),
            "pending_tasks": pending_count,
            "completed_tasks": len(course_tasks) - pending_count,
            "tasks": course_tasks,
        })

    return jsonify({
        "user": _sanitize_user(user),
        "total_courses": len(grouped),
        "courses": grouped,
    }), 200


@app.get("/api/users/<int:uid>/reminders")
def get_user_reminders(uid: int):
    """User + Task + Reminder: daftar pengingat tugas user beserta urgensi deadline."""
    user = _find_by_id(data.users, uid)
    if not user:
        return _error("User tidak ditemukan.", 404)

    active_only = request.args.get("active_only", "false").strip().lower() in {"true", "1", "yes"}
    user_tasks_by_id = {t["id"]: t for t in data.tasks if t["user_id"] == uid}

    joined = []
    for reminder in data.reminders:
        task = user_tasks_by_id.get(reminder["task_id"])
        if not task:
            continue
        if active_only and not reminder["active"]:
            continue

        course = _find_by_id(data.courses, task["course_id"])
        meta = _compute_deadline_meta(task["deadline"], task["status"])
        trigger_window_hours = 3 if reminder["type"] == "H-3_jam" else 24
        hours_rem = meta["hours_remaining"]
        is_triggered = (
            reminder["active"]
            and (not _is_completed(task["status"]))
            and hours_rem is not None
            and hours_rem <= trigger_window_hours
        )

        joined.append({
            "id": reminder["id"],
            "task_id": reminder["task_id"],
            "type": reminder["type"],
            "active": reminder["active"],
            "is_triggered": is_triggered,
            "task_title": task["title"],
            "task_deadline": task["deadline"],
            "task_status": task["status"],
            "course_id": task["course_id"],
            "course_name": course["name"] if course else "-",
            "course_code": course["code"] if course else "-",
            **meta,
        })

    joined.sort(key=lambda item: (not item["active"], item["task_deadline"]))

    return jsonify({
        "user": _sanitize_user(user),
        "total_reminders": len(joined),
        "active_reminders": sum(1 for r in joined if r["active"]),
        "triggered_reminders": sum(1 for r in joined if r["is_triggered"]),
        "reminders": joined,
    }), 200


@app.get("/api/users/<int:uid>/dashboard")
def get_user_dashboard(uid: int):
    """User + Task: ringkasan statistik dashboard tugas mahasiswa."""
    user = _find_by_id(data.users, uid)
    if not user:
        return _error("User tidak ditemukan.", 404)

    user_tasks = [_enrich_task(t) for t in data.tasks if t["user_id"] == uid]
    user_courses = [c for c in data.courses if c["user_id"] == uid]
    user_task_ids = {t["id"] for t in user_tasks}
    active_reminders = sum(
        1 for r in data.reminders if r["task_id"] in user_task_ids and r["active"]
    )

    total_tasks = len(user_tasks)
    completed_tasks = sum(1 for t in user_tasks if t["is_completed"])
    pending_tasks = total_tasks - completed_tasks
    due_within_24h = sum(1 for t in user_tasks if t["is_due_24h"])
    overdue_tasks = sum(1 for t in user_tasks if t["is_overdue"])

    urgent_tasks = [
        t for t in user_tasks if (not t["is_completed"]) and (t["is_due_24h"] or t["is_overdue"])
    ]
    urgent_tasks.sort(key=lambda t: t["deadline"])

    return jsonify({
        "user": _sanitize_user(user),
        "stats": {
            "total_tasks": total_tasks,
            "pending_tasks": pending_tasks,
            "completed_tasks": completed_tasks,
            "due_within_24h": due_within_24h,
            "overdue_tasks": overdue_tasks,
            "total_courses": len(user_courses),
            "active_reminders": active_reminders,
        },
        "urgent_tasks": urgent_tasks,
    }), 200


@app.patch("/api/tasks/<int:tid>/complete")
def complete_task(tid: int):
    """Task + Reminder: tandai tugas selesai & nonaktifkan seluruh reminder terkait."""
    task = _find_by_id(data.tasks, tid)
    if not task:
        return _error("Tugas tidak ditemukan.", 404)

    task["status"] = "Selesai"
    deactivated = []
    for reminder in data.reminders:
        if reminder["task_id"] == tid and reminder["active"]:
            reminder["active"] = False
            deactivated.append(reminder)

    return jsonify({
        "message": "Tugas ditandai selesai dan pengingat terkait dinonaktifkan.",
        "task": _enrich_task(task),
        "deactivated_reminders": deactivated,
    }), 200


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=True)
