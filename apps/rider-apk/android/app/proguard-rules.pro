# Capacitor & WebView Bridge Rules
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.getcapacitor.** { *; }
-keep class com.bayniks.rider.** { *; }
-keep class com.equimaps.capacitor_background_geolocation.** { *; }
-keepattributes SourceFile,LineNumberTable
