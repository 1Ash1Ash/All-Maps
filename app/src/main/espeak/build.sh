#!/bin/bash
# Baut libaussprache.so für alle Prozessorarten neu. Aufruf: ANDROID_NDK=… ESPEAK=<Ordner mit eSpeak NG> ./build.sh
# eSpeak NG: https://github.com/espeak-ng/espeak-ng, Stand 724808c5a83f9ef95fdd0db886ba7ba537ff224a
set -e
H=$(cd "$(dirname "$0")" && pwd); B=${BUILD:-$(mktemp -d)}; OUT=${OUT:-$H/../jniLibs}
for abi in ${ABIS:-arm64-v8a armeabi-v7a x86_64 x86}; do
  cmake -G Ninja -S "$ESPEAK" -B "$B/$abi" -DCMAKE_TOOLCHAIN_FILE="$ANDROID_NDK/build/cmake/android.toolchain.cmake" -DANDROID_ABI=$abi -DANDROID_PLATFORM=android-26 -DCMAKE_BUILD_TYPE=MinSizeRel \
    -DBUILD_SHARED_LIBS=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=ON -DUSE_ASYNC=OFF -DUSE_MBROLA=OFF -DUSE_LIBSONIC=OFF -DUSE_LIBPCAUDIO=OFF -DUSE_KLATT=OFF -DUSE_SPEECHPLAYER=OFF -DENABLE_TESTS=OFF \
    -DCMAKE_C_FLAGS="-DN_PATH_HOME=1024 -ffunction-sections -fdata-sections -fvisibility=hidden -ffile-prefix-map=$ESPEAK=espeak-ng" > "$B/$abi.log"
  ninja -C "$B/$abi" espeak-ng >> "$B/$abi.log"
  case $abi in arm64-v8a) t=aarch64-linux-android26;; armeabi-v7a) t=armv7a-linux-androideabi26;; x86_64) t=x86_64-linux-android26;; x86) t=i686-linux-android26;; esac
  mkdir -p "$OUT/$abi"
  "$ANDROID_NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/clang" --target=$t -shared -fPIC -Os -fvisibility=hidden -I"$ESPEAK/src/include" "$H/espeak_jni.c" $(find "$B/$abi" -name '*.a') -lm \
    -Wl,--gc-sections,--exclude-libs,ALL,-z,max-page-size=16384,-z,relro,-z,now,--build-id=none -s -o "$OUT/$abi/libaussprache.so"
done
ls -la "$OUT"/*/libaussprache.so
