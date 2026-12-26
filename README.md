# Prototypes Apps

Prototype apps collected in one place. Each folder is a separate app with its own setup notes.

## Work

| App | What it is | Copied from commit |
|---|---|---|
| [Designathon-Projectt](work/Designathon-Projectt) | Gen AI Designathon registration and arena | `4488362` |
| [Designathon-Project](work/Designathon-Project) | Mavericks Execution Platform: training batches, attendance, assessments | `a8deca1` |
| [Timer](work/Timer) | Designathon 12-hour event clock | `e806e28` |
| [Time_Sheet_Reminder](work/Time_Sheet_Reminder) | Weekly timesheet reminders | `c6359bd` |
| [training-task-hub](work/training-task-hub) | Day-to-day training tasks | `2071188` |
| [friendly-doodle](work/friendly-doodle) | Maverick Event Control Hub: QR passes and desk scanning | `3f66c1c` |
| [Procurement_Attendance_Generator](work/Procurement_Attendance_Generator) | Procurement attendance generator | `ce075bc` |
| [Mavericks_Attendance_Generator](work/Mavericks_Attendance_Generator) | Mavericks attendance generator | `0996853` |
| [Attendance_Tracker_Procurement_Team](work/Attendance_Tracker_Procurement_Team) | Procurement team attendance tracker | `c507380` |
| [In-Person-attendance-Tracking](work/In-Person-attendance-Tracking) | In-person attendance v1 (replaced by Attendance-tracking-In-Person) | `dd88c9e` |
| [in-person-attendance-tracking-External](work/in-person-attendance-tracking-External) | In-person attendance v1, external version | `524f352` |

## Games

| App | What it is | Copied from commit |
|---|---|---|
| [Hexaglitch](games/Hexaglitch) | Five-world multiplayer puzzle event | `02bdd2e` |
| [shadow-hunt](games/shadow-hunt) | Location-based office team game | `18efe61` |
| [Crazy-circuit-leaderboard-](games/Crazy-circuit-leaderboard-) | Live event leaderboard | `2d82564` |
| [Cybersecurity](games/Cybersecurity) | Hexa Quest capture-the-flag contest | `4470f6c` |
| [Cybersecurity-qr-registration](games/Cybersecurity-qr-registration) | Newer unmerged Hexa Quest version with QR registration | branch `qr-registration-memories` |

## Personal

| App | What it is | Copied from commit |
|---|---|---|
| [Weekend-Hackathon-](personal/Weekend-Hackathon-) | TalentGuard retention-risk prototype | `f26c749` |
| [Weekend-Hackathon-Venkatesh-branch](personal/Weekend-Hackathon-Venkatesh-branch) | Files from the unmerged Venkatesh branch | branch `Venkatesh` |
| [Jobs-Dashboard-](personal/Jobs-Dashboard-) | Jobs dashboard (snapshot; the original repo refreshes itself daily) | `8c74a53` |
| [wavelength-music-player](personal/wavelength-music-player) | Web music player | `dcd5d2c` |
| [AI-Token-Optimization-Evaluation-Repo](personal/AI-Token-Optimization-Evaluation-Repo) | Prompt compression challenge | `2a7e3f0` |

## Notes

- To deploy one app on Vercel, import this repo and set **Root Directory** to the app's folder.
- `.env` files and `node_modules` are not included. Add environment variables in Vercel.
- The two older attendance apps need `SEED_PASSWORD` set before running the seed script.
- GitHub Actions inside app folders do not run from here.
