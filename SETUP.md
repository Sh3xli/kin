# Setting up Kin with your real band data

About 20 minutes, once. After that it runs by itself every 30 minutes.

## How it works

```
Your Garmin accounts ──(every 30 min, on GitHub)──▶ kin_sync.py ──▶ data/kin.enc.json ──▶ Kin on both iPhones
                                                    locks the data with                 unlocks it on the phone
                                                    your shared passcode                with the same passcode
```

- **Your Garmin passwords are never stored.** Each of you types yours once into `setup_login.py` on your own computer. Only Garmin's login token is kept, scrambled with a random key that lives in a GitHub secret.
- **The published data is locked.** The app and the data file are public web pages, but the data is AES-256 encrypted with your passcode. Without the passcode it's unreadable.
- **The app works offline** with the last synced data.

Kin reads Garmin Connect through the open-source [python-garminconnect](https://github.com/cyberjunky/python-garminconnect) library, because Garmin offers no official API for personal use. It's widely used, but it's unofficial: if Garmin changes its sign-in, the sync can stop until the library is updated.

## 1. Connect both bands (on your computer)

You need Python 3.11 or newer. In a terminal, inside this folder:

```
pip install -r sync/requirements.txt
python sync/setup_login.py a
```

`a` is the first band (the coast), `b` the second (the desert). Type that person's Garmin email and password. If Garmin sends a code, type that too.

The first time, it prints a **token key** and saves it in `sync/.token_key`. Copy it somewhere safe; you'll paste it into GitHub in step 3.

Then your sister does the same for her band, on the same computer:

```
python sync/setup_login.py b
```

You now have `sync/tokens/a.enc` and `sync/tokens/b.enc`.

## 2. Put the folder on GitHub

1. Create a free account at github.com if you don't have one.
2. Make a new repository, for example `kin`. It has to be **public** for free GitHub Pages. That's fine, because the data and tokens are encrypted.
3. Upload this whole folder to it, with GitHub Desktop or `git push`.
   **Don't upload `sync/.token_key`.** The `.gitignore` file already skips it when you use git. If you drag files in through the website instead, leave that file out.

## 3. Add the secrets

In the repository: **Settings → Secrets and variables → Actions**.

| Kind | Name | Value |
|---|---|---|
| Secret | `KIN_PASSCODE` | A passcode you both share, e.g. four random words. You'll type it once on each phone. |
| Secret | `KIN_TOKEN_KEY` | The token key from step 1. |
| Variable (optional) | `KIN_TZ` | Your time zone. Defaults to `Asia/Dubai`; set it only if you're elsewhere, e.g. `Europe/London`. |

## 4. Turn on the website

**Settings → Pages → Build and deployment → Source: GitHub Actions.**

Then **Actions → Kin sync → Run workflow**. After about two minutes the app is live at:

```
https://<your-github-username>.github.io/<repository-name>/
```

The first run brings in today, yesterday and six older days. Each run after that adds six more, so about five weeks of history fills in over the first few hours.

## 5. Put it on both iPhones

Open the address in **Safari**, enter the passcode, then tap **Share → Add to Home Screen**.

## 6. On-time syncs with an outside timer

GitHub's own schedule is best-effort and often runs late or skips. An outside timer asks GitHub to sync at :00 and :30 every hour instead. GitHub's schedule stays on as a backup, and it skips itself when the timer already ran.

### On your computer (set up)

Windows Task Scheduler runs `sync/timer_tick.ps1` at :00 and :30. It uses the GitHub CLI's sign-in (`gh auth login`), so there's no extra key. It works while you're signed in to Windows and the computer is awake; when it's off or asleep, GitHub's schedule takes over.

```
powershell -ExecutionPolicy Bypass -File sync\install_timer.ps1          # set up or update
powershell -ExecutionPolicy Bypass -File sync\install_timer.ps1 -Remove  # take it away
```

Each call is logged in `%LOCALAPPDATA%\Kin\timer.log`. The task is called **Kin sync timer** in Task Scheduler.

### Always on, with cron-job.org (optional)

For on-time syncs even when the computer is off, a free timer at cron-job.org can make the same call. If you add it, remove the computer timer so the two don't both run.

**a. Make a GitHub key that can only start this sync.**
On GitHub: profile picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.

| Setting | Value |
|---|---|
| Token name | `kin timer` |
| Expiration | The longest it offers. Note the date; you'll renew the key then. |
| Repository access | **Only select repositories** → `Sh3xli/kin` |
| Permissions → Repository permissions → **Actions** | **Read and write** (leave everything else as it is) |

Click **Generate token** and copy it. GitHub shows it only once.

**b. Create the timer.**
Sign up at cron-job.org, then **Create cronjob**:

| Field | Value |
|---|---|
| Title | `Kin sync` |
| URL | `https://api.github.com/repos/Sh3xli/kin/actions/workflows/kin.yml/dispatches` |
| Execution schedule | **Every 30 minutes** |
| Advanced → Request method | **POST** |
| Advanced → Request body | `{"ref":"main"}` |
| Advanced → Headers | `Authorization` = `Bearer ` followed by your key<br>`Accept` = `application/vnd.github+json`<br>`X-GitHub-Api-Version` = `2022-11-28`<br>`Content-Type` = `application/json` |

Use **Test run** before saving. A response of **204** means GitHub accepted it, and a new "Kin sync" run appears under the repository's Actions tab. Save, and turn on failure notifications if you'd like an email when a call fails.

The key can only start Actions in this one repository. If it ever leaks, delete it on GitHub and make a new one.

## Looking after it

- **The footer of every page says when each band last synced.** Settings shows both bands.
- **If a band stops updating**, its Garmin sign-in has expired. Run `python sync/setup_login.py a` (or `b`) again and upload the new `sync/tokens/a.enc`. GitHub also emails you when a sync fails.
- **To change the passcode**, update the `KIN_PASSCODE` secret and run the workflow. Each phone will ask for the new one.
- **To lock a phone**, use Settings → Lock this phone.
- **Every sync is saved as a small commit** ("Sync band data"). That is how the refreshed sign-in and the history are kept between runs.

## Testing without accounts

```
python sync/kin_sync.py --demo
```

This uses a stand-in Garmin and writes a test `data/kin.enc.json` with the passcode `demo`. Delete `data/` afterwards so you don't publish it.
To see exactly what Garmin returns for your own account, run the real sync locally with `--raw sync/raw`. That folder is never uploaded.
