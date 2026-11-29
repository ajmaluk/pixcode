cmake_minimum_required(VERSION 3.21)

cmake_policy(SET CMP0091 NEW)
project(pixcode_native_ugrep LANGUAGES C CXX)

if(NOT MSVC)
  message(FATAL_ERROR "PixCode Windows ugrep must be built with MSVC")
endif()

foreach(source_name UGREP PCRE2 ZLIB BZIP2 ZSTD BROTLI)
  if(NOT DEFINED PIXCODE_${source_name}_SOURCE_DIR)
    message(FATAL_ERROR "Missing PIXCODE_${source_name}_SOURCE_DIR")
  endif()
endforeach()

if(NOT DEFINED PIXCODE_UGREP_OUTPUT_DIR)
  message(FATAL_ERROR "Missing PIXCODE_UGREP_OUTPUT_DIR")
endif()

set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(BUILD_TESTING OFF CACHE BOOL "" FORCE)

# Random build directories must not end up in the final PE, otherwise the same tool version cannot share a runtime cache across CLIs.
if(DEFINED PIXCODE_BUILD_PATH)
  add_compile_options("/pathmap:${PIXCODE_BUILD_PATH}=pixcode-native-search")
endif()

set(BUILD_STATIC_LIBS ON CACHE BOOL "" FORCE)
set(PCRE2_BUILD_PCRE2_8 ON CACHE BOOL "" FORCE)
set(PCRE2_BUILD_PCRE2_16 OFF CACHE BOOL "" FORCE)
set(PCRE2_BUILD_PCRE2_32 OFF CACHE BOOL "" FORCE)
set(PCRE2_BUILD_PCRE2GREP OFF CACHE BOOL "" FORCE)
set(PCRE2_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(PCRE2_SHOW_REPORT OFF CACHE BOOL "" FORCE)
set(PCRE2_STATIC_RUNTIME ON CACHE BOOL "" FORCE)
set(PCRE2_SUPPORT_JIT ON CACHE BOOL "" FORCE)
add_subdirectory("${PIXCODE_PCRE2_SOURCE_DIR}" pcre2 EXCLUDE_FROM_ALL)

set(SKIP_INSTALL_ALL ON CACHE BOOL "" FORCE)
add_subdirectory("${PIXCODE_ZLIB_SOURCE_DIR}" zlib EXCLUDE_FROM_ALL)

add_library(pixcode_bzip2 STATIC
  "${PIXCODE_BZIP2_SOURCE_DIR}/blocksort.c"
  "${PIXCODE_BZIP2_SOURCE_DIR}/huffman.c"
  "${PIXCODE_BZIP2_SOURCE_DIR}/crctable.c"
  "${PIXCODE_BZIP2_SOURCE_DIR}/randtable.c"
  "${PIXCODE_BZIP2_SOURCE_DIR}/compress.c"
  "${PIXCODE_BZIP2_SOURCE_DIR}/decompress.c"
  "${PIXCODE_BZIP2_SOURCE_DIR}/bzlib.c"
)
target_compile_definitions(pixcode_bzip2 PRIVATE _CRT_SECURE_NO_WARNINGS)
target_include_directories(pixcode_bzip2 PUBLIC "${PIXCODE_BZIP2_SOURCE_DIR}")

set(ZSTD_BUILD_CONTRIB OFF CACHE BOOL "" FORCE)
set(ZSTD_BUILD_PROGRAMS OFF CACHE BOOL "" FORCE)
set(ZSTD_BUILD_SHARED OFF CACHE BOOL "" FORCE)
set(ZSTD_BUILD_STATIC ON CACHE BOOL "" FORCE)
set(ZSTD_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(ZSTD_USE_STATIC_RUNTIME ON CACHE BOOL "" FORCE)
add_subdirectory("${PIXCODE_ZSTD_SOURCE_DIR}/build/cmake" zstd EXCLUDE_FROM_ALL)

set(BROTLI_BUNDLED_MODE ON CACHE BOOL "" FORCE)
add_subdirectory("${PIXCODE_BROTLI_SOURCE_DIR}" brotli EXCLUDE_FROM_ALL)

set(PIXCODE_VIIZ_SOURCE_DIR "${PIXCODE_UGREP_SOURCE_DIR}/lzma/C")
add_library(pixcode_viiz STATIC
  "${PIXCODE_VIIZ_SOURCE_DIR}/viizip.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/7zAlloc.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/7zArcIn.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/7zBuf.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/7zBuf2.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/7zCrc.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/7zCrcOpt.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/7zDec.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/7zFile.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/7zStream.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/Bcj2.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/Bra.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/Bra86.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/BraIA64.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/CpuArch.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/Delta.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/Lzma2Dec.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/LzmaDec.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/Ppmd7.c"
  "${PIXCODE_VIIZ_SOURCE_DIR}/Ppmd7Dec.c"
)
target_compile_definitions(pixcode_viiz PRIVATE
  Z7_PPMD_SUPPORT
  Z7_EXTRACT_ONLY
  NDEBUG
  _CRT_SECURE_NO_WARNINGS
)
target_include_directories(pixcode_viiz PUBLIC "${PIXCODE_VIIZ_SOURCE_DIR}")

set(PIXCODE_REFLEX_SOURCES
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/block_scripts.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/composer.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/convert.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/debug.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/error.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/input.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/language_scripts.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/letter_case.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/letter_scripts.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/matcher.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/pattern.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/posix.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/simd.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/unicode.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/lib/utf8.cpp"
)

add_library(pixcode_reflex STATIC ${PIXCODE_REFLEX_SOURCES})
target_compile_definitions(pixcode_reflex PRIVATE WITH_NO_CODEGEN)

add_executable(ugrep
  "${PIXCODE_UGREP_SOURCE_DIR}/src/ugrep.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/src/cnf.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/src/glob.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/src/output.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/src/query.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/src/screen.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/src/stats.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/src/vkey.cpp"
  "${PIXCODE_UGREP_SOURCE_DIR}/src/zopen.c"
)

add_library(pixcode_ugrep_contract INTERFACE)
target_compile_definitions(pixcode_ugrep_contract INTERFACE
  HAVE_LIBBROTLI
  HAVE_LIBBZ2
  HAVE_LIBZ
  HAVE_LIBZSTD
  HAVE_PCRE2
  NDEBUG
  PCRE2_STATIC
  WITH_COLOR
  WITH_NO_INDENT
  _CONSOLE
  _CRT_NONSTDC_NO_WARNINGS
  _CRT_SECURE_NO_WARNINGS
)
if(CMAKE_GENERATOR_PLATFORM STREQUAL "ARM64")
  target_compile_definitions(pixcode_ugrep_contract INTERFACE HAVE_NEON)
else()
  target_compile_definitions(pixcode_ugrep_contract INTERFACE HAVE_SSE2)
endif()
target_compile_features(pixcode_ugrep_contract INTERFACE cxx_std_17)
# ugrep pinned sources are BOM-less UTF-8; parsing as CP936 on Chinese Windows triggers C4819/C1070 and alters UTF-8 string literals.
target_compile_options(pixcode_ugrep_contract INTERFACE
  /utf-8
  $<$<COMPILE_LANGUAGE:CXX>:/EHsc>
)
target_include_directories(pixcode_ugrep_contract INTERFACE
  "${PIXCODE_UGREP_SOURCE_DIR}/include"
  "${PIXCODE_UGREP_SOURCE_DIR}/src"
  "${PIXCODE_VIIZ_SOURCE_DIR}"
)

target_link_libraries(pixcode_reflex PRIVATE pixcode_ugrep_contract pcre2-8-static)
target_link_libraries(ugrep PRIVATE
  pixcode_ugrep_contract
  pixcode_reflex
  pixcode_viiz
  pcre2-8-static
  zlibstatic
  pixcode_bzip2
  libzstd_static
  brotlienc
  brotlidec
  brotlicommon
)
target_link_options(ugrep PRIVATE /Brepro)
set_target_properties(ugrep PROPERTIES
  RUNTIME_OUTPUT_DIRECTORY "${PIXCODE_UGREP_OUTPUT_DIR}"
  RUNTIME_OUTPUT_DIRECTORY_RELEASE "${PIXCODE_UGREP_OUTPUT_DIR}"
)
