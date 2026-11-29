cmake_minimum_required(VERSION 3.21)

cmake_policy(SET CMP0091 NEW)
project(pixcode_preinstalled_entry_shim LANGUAGES C)

if(NOT MSVC)
  message(FATAL_ERROR "PixCode preinstalled entry shim must be built with MSVC")
endif()
if(NOT DEFINED PIXCODE_SHIM_OUTPUT_DIR)
  message(FATAL_ERROR "Missing PIXCODE_SHIM_OUTPUT_DIR")
endif()

# Static link C runtime library: shim is copied to the pre-installed bin directory and runs independently, without relying on the VC++ runtime library of the target machine.
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

add_executable(pixcode-preinstalled-entry-shim shim.c)
target_compile_definitions(pixcode-preinstalled-entry-shim PRIVATE UNICODE _UNICODE WIN32_LEAN_AND_MEAN)
# /Brepro removes the timestamp, and the same source code produces the same bytes; whether the entry needs to be replaced is judged by SHA-256.
target_compile_options(pixcode-preinstalled-entry-shim PRIVATE /W4 /WX /utf-8 /guard:cf /Brepro)
target_link_options(pixcode-preinstalled-entry-shim PRIVATE /GUARD:CF /Brepro /SUBSYSTEM:CONSOLE)
set_target_properties(pixcode-preinstalled-entry-shim PROPERTIES
  RUNTIME_OUTPUT_DIRECTORY "${PIXCODE_SHIM_OUTPUT_DIR}"
  RUNTIME_OUTPUT_DIRECTORY_RELEASE "${PIXCODE_SHIM_OUTPUT_DIR}"
)
