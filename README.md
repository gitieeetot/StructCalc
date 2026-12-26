# StructCalc
Static prototype: Mathcad & Excel RC templates (ACI 318 / NSCP 2015) + Formulas & Learning hub.

- Local: copy to `C:\xampp\htdocs\strucalc\` -> http://localhost/strucalc/
- InfinityFree: upload the folder CONTENTS into `htdocs` (index.html directly inside).
- Keep filenames lowercase (Linux is case-sensitive).
- Replace the SVGs in `assets/images/sheets/` with real sheet exports (same filenames, or edit `index.html`).
- Contact form is a front-end demo only; email/Messenger links are placeholders.
- Calculator: calculator.html (Beamby, Kulom and Powthing demos). Defaults and input labels follow the supplied Excel templates; results remain simplified engineering checks and must be verified independently.
- Excel downloads: assets/templates/Beamby-2.0.xlsm, assets/templates/Kulom-2.0.xlsm, assets/templates/Powthing-3.0.xlsm.
- Calculator outputs are grouped in the Downloads header dropdown: CSV results, schematic DXF, XLSX results, or a StrucCalc project JSON. **Download PDF** opens the browser print dialog; choose **Save as PDF** there. The XLSX is a calculation snapshot, not a workbook that recalculates the design.
- The Excel template link remains separate from the generated-results dropdown and downloads the selected element's `.xlsm` template.
- Save/reopen calculator projects with the `.strucalc.json` file. It stores the selected template, inputs, project details, code basis, and units on the user's device; no project data is uploaded. The JSON schema is versioned.
- The live section drawings use responsive inline SVG and also export to DXF. Drawings are schematic and must be checked before construction use.
- All calculator outputs are preliminary aids; verify formulas, assumptions, detailing, and results independently with the engineer of record.

## Deploy (GitHub -> InfinityFree)
The workflow in `.github/workflows/deploy.yml` uploads the site contents to InfinityFree's `/structcalc.infinityfreeapp.com/htdocs/` directory over FTP whenever changes are pushed to `main`. It deploys `.htaccess` cache headers and adds a commit-specific version to CSS/JavaScript URLs, so browsers fetch updated assets after each deployment. Saving a file in VS Code does not deploy it by itself: commit the changes and push the commit to `main`.

Configure these repository secrets in GitHub under **Settings -> Secrets and variables -> Actions**:

- `FTP_SERVER`: the FTP hostname shown in InfinityFree account details (not the File Manager URL).
- `FTP_USERNAME`: the FTP username shown in InfinityFree account details.
- `FTP_PASSWORD`: the FTP password.

Never put FTP credentials in source files or commit them. To deploy without a new push, run **Deploy to InfinityFree** manually from the repository's **Actions** tab.
