# Jadwiga English Feed

Free English–Polish learning app for Jadwiga School in Lublin.

This school pilot contains 633 illustrated vocabulary cards, 158 interactive text quizzes, and 40 language mini-lessons. Browse a randomized Feed, use Swipe mode for recall, and save vocabulary for revision. It uses local school-email profiles, without online student accounts, ads, analytics, external APIs, or listening challenges. Learning progress is stored only in the browser, separately for each local profile. CEFR and E8 labels are provisional; educational content feedback is welcome.

## GitHub Pages
Select Settings → Pages → Deploy from a branch → main → / (root) → Save. The site uses relative asset paths and can be installed from a supported HTTPS browser. Open it online initially so the service worker can prepare offline access.

The repository contains only the student-facing site. No private source workbook, teacher review archive or student data is included. Generated scenes are illustrative and are not official school photography.

## School branding
The official school emblem displayed in the header is sourced from [the school website](https://jadwiga.lublin.pl/) ([original logo asset](https://jadwiga.lublin.pl/assets/logo-jadwiga-DJiQVDhP.png)). It is stored locally for offline availability; the original logo artwork is unchanged.

## Temporary school-email profiles
The entry screen accepts only syntactically valid addresses in either exact school domain, `@live.edja.pl` or `@jadwiga.lublin.pl` (case insensitive). Profiles, the supplied address and learning progress are local to the browser. No password is requested, and no email is sent or verified. Sign out in Settings to switch profiles. This is a client-side entry check only, **not authentication or a security boundary**: anyone who knows or invents a matching address can enter, and the repository and static app assets remain publicly accessible. Real access control requires verified school authentication and protected hosting.
