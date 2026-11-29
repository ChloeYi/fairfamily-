# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# ---- FairFamily: release minify (R8) keep rules ----
# Stack traces readable in Play Console (mapping.txt is uploaded with the bundle)
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,Exceptions

# Capacitor plugins are found by reflection from JS
-keep public class * extends com.getcapacitor.Plugin { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * {
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.PluginMethod public <methods>;
}
-keep class com.getcapacitor.** { *; }
-dontwarn com.getcapacitor.**

# WebView <-> JS bridge
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# The auth plugin ships a Facebook handler, but the Facebook SDK is not in this app
# (compileOnly in the plugin). Without this R8 fails the release build: "Missing class com.facebook..."
-dontwarn com.facebook.**

# @capacitor-firebase/authentication (Google Sign-In)
-keep class io.capawesome.capacitorjs.plugins.firebase.authentication.** { *; }
-keep class com.google.android.gms.auth.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
-keep class androidx.credentials.** { *; }
-dontwarn androidx.credentials.**

# @capacitor/camera
-keep class com.capacitorjs.plugins.camera.** { *; }
