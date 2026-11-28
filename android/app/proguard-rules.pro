# Add project specific ProGuard rules here.
# Preserve Capacitor plugins, bridge methods, and WebView JS interfaces.

-keep class com.aspire.learning.** { *; }
-keepclassmembers class com.aspire.learning.** { *; }

-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.annotation.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @android.webkit.JavascriptInterface <methods>;
}

-keep class com.getcapacitor.** { *; }
-dontwarn com.getcapacitor.**
