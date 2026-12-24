// Verbindung zu eSpeak NG (GPL-3.0-or-later): Text → Lautschrift für die eingebaute Stimme. Tonausgabe wird nicht benutzt.
#include <jni.h>
#include <stdlib.h>
#include <string.h>
#include <espeak-ng/speak_lib.h>

#define SENTENCE 0x00080000
static int ready = 0;

JNIEXPORT jboolean JNICALL Java_app_umsicht_Espeak_open(JNIEnv *env, jobject self, jstring dir, jstring voice) {
    const char *d = (*env)->GetStringUTFChars(env, dir, NULL), *v = (*env)->GetStringUTFChars(env, voice, NULL);
    if (d && v) {
        // zweites Laden würde Tabellen freigeben, die noch benutzt werden: nur einmal je Prozess
        if (!ready) ready = espeak_Initialize(AUDIO_OUTPUT_SYNCHRONOUS, 0, d, 0x8000 /* DONT_EXIT */) > 0;
        if (ready && espeak_SetVoiceByName(v) != EE_OK) { if (d) (*env)->ReleaseStringUTFChars(env, dir, d); (*env)->ReleaseStringUTFChars(env, voice, v); return JNI_FALSE; }
    }
    if (d) (*env)->ReleaseStringUTFChars(env, dir, d);
    if (v) (*env)->ReleaseStringUTFChars(env, voice, v);
    return ready ? JNI_TRUE : JNI_FALSE;
}

// Je Satzteil eine Zeile: Lautschrift, Tabulator, Satzzeichen, Tabulator, 1 = Satzende
JNIEXPORT jstring JNICALL Java_app_umsicht_Espeak_phonemes(JNIEnv *env, jobject self, jbyteArray utf8) {
    if (!ready) return (*env)->NewStringUTF(env, "");
    jsize n = (*env)->GetArrayLength(env, utf8);
    char *text = malloc((size_t) n + 1);
    if (!text) return (*env)->NewStringUTF(env, "");
    (*env)->GetByteArrayRegion(env, utf8, 0, n, (jbyte *) text); text[n] = 0;
    const void *p = text; size_t len = 0, cap = 1024; char *out = malloc(cap);
    if (out) out[0] = 0;
    while (out && p) {
        int end = 0; const char *ph = espeak_TextToPhonemesWithTerminator(&p, espeakCHARS_UTF8, espeakPHONEMES_IPA, &end);
        if (!ph) break;
        int type = end & 0x000FF000; const char *mark = "";
        if (end & SENTENCE) mark = (type & 0x7000) == 0x2000 ? "?" : (type & 0x7000) == 0x3000 ? "!" : ".";
        else if (end & 0x00040000) mark = (end & 0xFFF) == 20 ? "," : (type & 0x7000) == 0x1000 ? ";" : ":";
        size_t need = strlen(ph) + 8;
        if (len + need > cap) { cap = (len + need) * 2; char *x = realloc(out, cap); if (!x) break; out = x; }
        char *q = out + len; strcpy(q, ph); for (char *c = q; *c; c++) if (*c == '\n' || *c == '\t') *c = ' ';
        strcat(q, "\t"); strcat(q, mark); strcat(q, (end & SENTENCE) ? "\t1\n" : "\t0\n"); len += strlen(q);
    }
    jstring r = (*env)->NewStringUTF(env, out ? out : ""); free(out); free(text); return r;
}
