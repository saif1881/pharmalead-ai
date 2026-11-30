# How to share PharmaLead AI

This is a password-free hackathon **demo** with basic browser protections. A ZIP file alone is not a live website: to send a link that works outside your home network, first publish the app on a hosting service. The steps below use GitHub and Render; you must create the accounts and complete the deployment yourself.

## Important before sharing

- **Anyone with the public link can view and change the demo leads. There is no login, access control, or production security. Use fictional data only. Never enter real patient or customer information.**
- Render's free web service uses temporary storage. Its SQLite data can be lost when the service spins down, restarts, or redeploys. It may take time to wake after inactivity. This is not a permanent database or guaranteed always-on hosting. See [Render free service limits](https://render.com/docs/free).
- The public website is one shared demo: viewers see and can change the same current records while that service is running. They do not get private accounts or separate databases.
- The ZIP does **not** contain your previous local database. Do not upload a local database or sensitive files to GitHub.

## Publish a public link with GitHub and Render

1. Extract the ZIP. Open the extracted **`pharmalead`** folder. You should see `server.py`, `index.html`, `requirements.txt`, `render.yaml` and the `assets` folder.
2. Create or sign in to a [GitHub](https://github.com/) account. Create a **new public repository** called, for example, `pharmalead-ai`.
3. In the new repository, choose **Add file → Upload files**. Upload the **contents of the `pharmalead` folder**, including the `assets` folder—not the ZIP file and not just the outer folder. Make sure `server.py` and `requirements.txt` are at the repository root. Do not upload `pharmalead.db`, `.env`, keys, credentials, or real personal information. Commit the files.
4. Create or sign in to a [Render](https://render.com/) account. From its dashboard select **New → Web Service**. Connect GitHub if prompted, and select your public repository.
5. Set the runtime to **Python**, then enter:
   - **Build command:** `pip install -r requirements.txt`
   - **Start command:** `python server.py`
   - **Instance type:** Free, if available and appropriate for your demo.
   - **Environment variable:** `PUBLIC_HTTPS` = `true` (enables HTTPS-related security headers; use only when the site is hosted over HTTPS).
6. Create the web service and wait for deployment to finish. Render gives it a public `https://...onrender.com` URL. Open that URL on your phone and computer; send that **exact address** to your team or judges. They need a browser and internet access, not Python.
7. In the hosted website, the **Share** button opens your device's share sheet where supported, or copies the link. The button will not share a `localhost` address because it only works on the machine running the server.

If your files are inside a nested `pharmalead` folder on GitHub instead of at the repository root, configure Render's **Root Directory** as `pharmalead`. The included `render.yaml` is an optional Blueprint configuration; manual Web Service setup above also works.

See Render's [first deploy guide](https://render.com/docs/your-first-deploy) for current instructions. Hosting plan availability and limits may change.

## Temporary option: another device on the same Wi-Fi

This does **not** create an internet link and only works while your computer remains on and running the server:

1. Connect your computer and phone to the same Wi-Fi.
2. Start `START-WINDOWS.bat` and keep the window open.
3. Open another Command Prompt, type `ipconfig`, and look for the **IPv4 Address** under the Wi-Fi adapter (for example, `192.168.1.5`).
4. On the phone, enter `http://YOUR-COMPUTER-IP:8000` in a browser, replacing `YOUR-COMPUTER-IP` with the actual address. For the example above, that is `http://192.168.1.5:8000`.
5. If it doesn't connect, the Wi-Fi may isolate devices or Windows Firewall may block Python. Only allow access on a trusted private network; avoid public Wi-Fi. Your phone must remain on the same network.

The LAN demo uses plain HTTP and has no login or encryption. Use only fictional data and do not expose it to the public internet by port-forwarding.
