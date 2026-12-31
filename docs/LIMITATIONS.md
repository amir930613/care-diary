# Limitations

- **Reminders and timers** in the web version work while the app is open (the Android app plans reminders in the system, 45 days ahead, and they come while it is closed; open it at least once in that time). iOS and Android suspend closed web apps, and there is no server to send push messages. A timer keeps its end time, so it is correct when the app is opened again, but it cannot ring while closed. Workaround: Напоминания, «Файл для календаря» adds neutral repeating events to the phone's calendar.
- **iPhone notifications** need the app on the Home Screen and the user's permission.
- **Storage** lives in one browser on one device. The system may clear it when space is short, and Safari may clear sites that are not installed and not used for a while. The app asks for persistent storage and warns when it is not granted. Regular backups are the only reliable protection.
- **Protection**: records on the device are not encrypted by the app. A backup is encrypted only when a password is set. A forgotten password cannot be recovered.
- **Profiles**: each has its own database on this device. Reminders, backup and restore work for the open profile only.
- **Seller's plan for adults** repeats a brochure. It is not medical advice, and it is unavailable for people under 18, in pregnancy and while breastfeeding.
- **Date and time pickers** are the phone's own, so inside a field they follow the phone's region format. All other text uses the 24-hour format.
- **Stock** is counted only from the answer to «На сколько приёмов хватает упаковки?» and real marks. Drops and pinches cannot be converted, so without an answer nothing is counted.
- **Lock** closes the screen; the records are not encrypted by it, and a forgotten code cannot be recovered. In a browser the preview in the list of open apps may still show the last screen.
- **Handing the schedule over** copies it once; later marks and changes stay on each phone. The code holds a link to the published site: an ordinary phone camera opens that site, so scan it from «Принять схему» inside the diary until version 3.1 is published there.
- **Growth charts** use the WHO standards for children under five; they are not corrected for a birth before term. The diary shows the lines and gives no judgement.
- **Cycle forecast** is a rough window from the person's own records, not for contraception. **Coincidences** only count days and leave products out.
- **Visit reminders** come by themselves only in the installed Android app; the web version shows a line on «Сегодня» and offers a calendar file.
- **One diary on two phones** is not possible: there is no server. A parent can send the other one a text summary of the day.
- **Requests and reviews** are texts the person sends with the phone's own share window. The app does not know whether they were delivered.
- **Body map** is a simplified drawing for orientation, not a medical atlas.
- **Tested** in desktop Chrome at Pixel 7, iPhone 15 and iPhone SE screen sizes. Not tested on physical devices or in Safari/WebKit.
- **Build tools**: `npm audit` lists moderate findings in workbox-build (glob, minimatch). They run only at build time and are not part of the app.
