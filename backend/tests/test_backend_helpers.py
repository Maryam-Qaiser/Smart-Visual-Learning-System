import unittest
from unittest.mock import Mock

from fastapi import HTTPException
from pydantic import ValidationError

from app.main import ProfileInput, commit_or_500


class ProfileValidationTests(unittest.TestCase):
    def test_trims_valid_name(self):
        profile = ProfileInput(full_name="  Maryam Qaiser  ")
        self.assertEqual(profile.full_name, "Maryam Qaiser")

    def test_rejects_whitespace_only_name(self):
        with self.assertRaises(ValidationError):
            ProfileInput(full_name="   \t  ")


class DatabaseCommitTests(unittest.TestCase):
    def test_failed_commit_rolls_back_and_returns_safe_error(self):
        session = Mock()
        session.commit.side_effect = RuntimeError("sensitive driver detail")

        with self.assertRaises(HTTPException) as raised:
            commit_or_500(session, "Could not save this profile.")

        self.assertEqual(raised.exception.status_code, 500)
        self.assertEqual(raised.exception.detail, "Could not save this profile.")
        self.assertNotIn("sensitive", raised.exception.detail)
        session.rollback.assert_called_once_with()


if __name__ == "__main__":
    unittest.main()
