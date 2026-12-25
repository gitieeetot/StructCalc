# Strucalc
Static prototype: Mathcad & Excel RC templates (ACI 318 / NSCP 2015) + Formulas & Learning hub.

- Local: copy to `C:\xampp\htdocs\strucalc\` -> http://localhost/strucalc/
- InfinityFree: upload the folder CONTENTS into `htdocs` (index.html directly inside).
- Keep filenames lowercase (Linux is case-sensitive).
- Replace the SVGs in `assets/images/sheets/` with real sheet exports (same filenames, or edit `index.html`).
- Contact form is a front-end demo only; email/Messenger links are placeholders.
- Calculator: calculator.html (Beamby, Kulom and Powthing demos). Defaults and input labels follow the supplied Excel templates; results remain simplified engineering checks and must be verified independently.
- Excel downloads: assets/templates/Beamby-2.0.xlsm, assets/templates/Kulom-2.0.xlsm, assets/templates/Powthing-3.0.xlsm.
- The live section drawings use responsive inline SVG and also export to DXF.

## Deploy (GitHub -> InfinityFree)
Push to `main` and the workflow in `.github/workflows/deploy.yml` uploads changed files over FTP.
Secrets needed in the GitHub repo: `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`. Never commit passwords.
