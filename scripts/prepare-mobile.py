"""Prepare generated Flutter platform projects. Run after flutter create."""
import pathlib, shutil, sys, os, xml.etree.ElementTree as ET, plistlib
root=pathlib.Path(sys.argv[1]).resolve()
src=pathlib.Path(__file__).resolve().parents[1]/"mobile"
for folder in ("lib","assets","test","integration_test"):
    dest=root/folder
    if dest.exists(): shutil.rmtree(dest)
    shutil.copytree(src/folder,dest)
shutil.copy2(src/"pubspec.yaml",root/"pubspec.yaml")
ns="http://schemas.android.com/apk/res/android"; ET.register_namespace("android",ns)
manifest=root/"android/app/src/main/AndroidManifest.xml"
if manifest.exists():
    tree=ET.parse(manifest); r=tree.getroot(); app=r.find("application")
    app.set(f"{{{ns}}}label","Almukhbity TV"); app.set(f"{{{ns}}}usesCleartextTraffic","false")
    app.set(f"{{{ns}}}allowBackup","false")
    app.set(f"{{{ns}}}fullBackupContent","false")
    if not any(x.get(f"{{{ns}}}name")=="android.permission.INTERNET" for x in r.findall("uses-permission")):
        ET.SubElement(r,"uses-permission",{f"{{{ns}}}name":"android.permission.INTERNET"})
    tree.write(manifest,encoding="utf-8",xml_declaration=True)
    gradle=root/"android/app/build.gradle.kts"
    if gradle.exists():
        text=gradle.read_text().replace("minSdk = flutter.minSdkVersion","minSdk = 24")
        # A pilot built with an ephemeral key must not conflict with an older build.
        # Keep the production package id only when the owner provides a persistent release key.
        signed = bool(os.getenv('ALM_ANDROID_KEYSTORE_PATH'))
        if signed:
            config = """    signingConfigs {
        create("almRelease") {
            storeFile = file(System.getenv("ALM_ANDROID_KEYSTORE_PATH"))
            storePassword = System.getenv("ALM_ANDROID_STORE_PASSWORD")
            keyAlias = System.getenv("ALM_ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("ALM_ANDROID_KEY_PASSWORD")
        }
    }
"""
            text = text.replace('    buildTypes {', config + '    buildTypes {').replace('signingConfig = signingConfigs.getByName("debug")','signingConfig = signingConfigs.getByName("almRelease")')
        else:
            text=text.replace('applicationId = "tv.almukhbity.app"','applicationId = "tv.almukhbity.pilot.v122"')
            if 'applicationId = "tv.almukhbity.pilot.v122"' not in text:
                raise RuntimeError('Could not set isolated pilot application ID')
        gradle.write_text(text)
    activity=root/"android/app/src/main/kotlin/tv/almukhbity/app/MainActivity.kt"
    if activity.exists():
        shutil.copy2(src/"platform/android/MainActivity.kt",activity)
    else:
        raise RuntimeError("Expected Android MainActivity not generated")
    for icon in (root/"android/app/src/main/res").glob("mipmap-*/ic_launcher.png"):
        from subprocess import run
        dims={"mipmap-mdpi":48,"mipmap-hdpi":72,"mipmap-xhdpi":96,"mipmap-xxhdpi":144,"mipmap-xxxhdpi":192}
        size=dims.get(icon.parent.name,96)
        run(["python3","-c","from PIL import Image; import sys; Image.open(sys.argv[1]).resize((int(sys.argv[3]),int(sys.argv[3]))).save(sys.argv[2])",str(src/"assets/icon.png"),str(icon),str(size)],check=True)
info=root/"ios/Runner/Info.plist"
if info.exists():
    data=plistlib.loads(info.read_bytes())
    data.update({"CFBundleDisplayName":"Almukhbity TV","NSPhotoLibraryUsageDescription":"Select Islamic videos to upload.","NSCameraUsageDescription":"Record videos for your Almukhbity TV profile.","NSMicrophoneUsageDescription":"Record sound for videos you choose to publish."})
    info.write_bytes(plistlib.dumps(data))
    # The iOS deployment target is raised to support current player plugins.
    pod=root/"ios/Podfile"
    if pod.exists():
        text=pod.read_text().replace("# platform :ios, '13.0'","platform :ios, '13.0'")
        pod.write_text(text)
    # Generate every existing app icon size from the brand artwork.
    from subprocess import run
    for icon in (root/"ios/Runner/Assets.xcassets/AppIcon.appiconset").glob("*.png"):
        run(["python3","-c","from PIL import Image; import sys; sz=Image.open(sys.argv[2]).size; Image.open(sys.argv[1]).convert('RGB').resize(sz).save(sys.argv[2])",str(src/"assets/icon.png"),str(icon)],check=True)
