# Ungenutzten Code weglassen (kleinere App, schnellerer Start), aber nichts umbenennen: Fehlermeldungen bleiben lesbar, der Quelltext ist ohnehin offen.
-dontobfuscate
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
# Aufrufe aus der Web-Oberfläche (UmsichtNative.*)
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
# Rechenkern der eigenen Stimmen: sein C++-Teil sucht Klassen, Felder und Methoden nach Namen
-keep class ai.onnxruntime.** { *; }
-keepclasseswithmembernames class * { native <methods>; }
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
