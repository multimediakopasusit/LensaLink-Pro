@echo off
echo === LensaLink Pro v2.3 Auto APK Builder ===
call npm install
if not exist android call npx cap add android
if not exist android\app\src\main\java\com\lensalink\pro mkdir android\app\src\main\java\com\lensalink\pro
if not exist android\app\src\main\res\xml mkdir android\app\src\main\res\xml
copy /Y android-plugin\UsbPtpCameraPlugin.java android\app\src\main\java\com\lensalink\pro\
copy /Y android-plugin\MainActivity.java android\app\src\main\java\com\lensalink\pro\
copy /Y android-plugin\device_filter.xml android\app\src\main\res\xml\
call npx cap sync android
cd android
call gradlew.bat assembleDebug
copy /Y app\build\outputs\apk\debug\app-debug.apk ..\LensaLinkPro-v2.3.apk
echo.
echo SELESAI! File APK tersimpan di: LensaLinkPro-v2.3.apk
pause
