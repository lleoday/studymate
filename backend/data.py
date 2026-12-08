"""
In-memory hardcoded data store for StudyMate.

No database is used; all entities (users, courses, tasks, reminders) are stored
as Python lists of dictionaries and initialized with realistic dummy data.
"""

from datetime import datetime, timedelta


def _iso_offset(**kwargs) -> str:
    """Return an ISO-8601 local timestamp relative to the current time."""
    target = datetime.now() + timedelta(**kwargs)
    return target.replace(second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M")


def _build_initial_data():
    """Construct fresh copies of initial dummy data."""
    initial_users = [
        {
            "id": 1,
            "name": "Nurul Muta'Alya",
            "email": "nurul@mahasiswa.ac.id",
            "password": "123456",
        },
        {
            "id": 2,
            "name": "Fidela Marshallwa",
            "email": "fidela@mahasiswa.ac.id",
            "password": "123456",
        },
        {
            "id": 3,
                        "name": "Nisya Dhea Zhaqinah",
                        "email": "nisya@mahasiswa.ac.id",
                        "password": "123A!",
        },
    ]

    initial_courses = [
        {
            "id": 1,
            "user_id": 1,
            "name": "Komputasi Awan & Terdistribusi",
            "code": "IF02",
            "lecturer": "Cahyo Prihantoro, S.Kom., M.Eng",
        },
        {
            "id": 2,
            "user_id": 1,
            "name": "Tata Tulis Ilmiah",
            "code": "IF02",
            "lecturer": "Trihastuti Yuniati, S.Kom., M.T.",
        },
        {
            "id": 3,
            "user_id": 1,
            "name": "Pengolahan Bahasa Alami",
            "code": "IF02",
            "lecturer": "Muhammad Zidny Naf'an, S.Kom., M.Kom.",
        },
        {
            "id": 4,
            "user_id": 2,
            "name": "Manajemen Proyek",
            "code": "IF02",
            "lecturer": "Muhammad Lulu Latif Usman, S.Pd., M.Han.",
        },
    ]

    initial_tasks = [
        {
            "id": 1,
            "user_id": 1,
            "course_id": 1,
            "title": "Tugas 9 Komputasi Awan",
            "deadline": _iso_offset(hours=2),
            "status": "Proses",
        },
        {
            "id": 2,
            "user_id": 1,
            "course_id": 1,
            "title": "Quiz Komputasi Awan",
            "deadline": _iso_offset(hours=14),
            "status": "Baru",
        },
        {
            "id": 3,
            "user_id": 1,
            "course_id": 2,
            "title": "Quiz Tata Tulis",
            "deadline": _iso_offset(days=-1),
            "status": "Selesai",
        },
        {
            "id": 4,
            "user_id": 1,
            "course_id": 3,
            "title": "Responsi 3",
            "deadline": _iso_offset(days=2),
            "status": "Baru",
        },
    ]

    initial_reminders = [
        {
            "id": 1,
            "task_id": 1,
            "type": "H-3_jam",
            "active": True,
        },
        {
            "id": 2,
            "task_id": 2,
            "type": "H-1",
            "active": True,
        },
        {
            "id": 3,
            "task_id": 3,
            "type": "H-1",
            "active": False,
        },
        {
            "id": 4,
            "task_id": 4,
            "type": "H-1",
            "active": True,
        },
    ]

    return initial_users, initial_courses, initial_tasks, initial_reminders


users, courses, tasks, reminders = _build_initial_data()


def get_next_id(collection: list[dict]) -> int:
    """Return the next sequential integer ID for a collection."""
    if not collection:
        return 1
    return max(item["id"] for item in collection) + 1


def reset_data() -> None:
    """Reset in-memory collections back to initial dummy records (useful for tests)."""
    new_users, new_courses, new_tasks, new_reminders = _build_initial_data()
    users[:] = new_users
    courses[:] = new_courses
    tasks[:] = new_tasks
    reminders[:] = new_reminders
