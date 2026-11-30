"""Security helpers skeleton — TV1 implements password hashing and HMAC token auth."""


def hash_password(password: str) -> str:
    raise NotImplementedError("TV1: implement password hashing")


def verify_password(password: str, stored: str) -> bool:
    raise NotImplementedError("TV1: implement password verification")


def issue_token(user_id: int, role: str, ttl_seconds: int = 8 * 60 * 60) -> str:
    raise NotImplementedError("TV1: implement token issuing")


def read_token(token: str) -> dict | None:
    raise NotImplementedError("TV1: implement token verification")
