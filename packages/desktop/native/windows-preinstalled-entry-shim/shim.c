/*
 * Windows entry shim for pre-installed tools. See docs/preinstalled-tools/windows-entry-shim.md for specifications.
 *
 * Read the .shim configuration (UTF-8 JSON) with the same name as itself, set the environment according to the configuration, start the target, and wait for the target to end.
 * Exit with the target's exit code. The caller parameter takes the original text after the first parameter in GetCommandLineW and appends it as it is.
 * It only relies on Windows API and C runtime library, uses wide characters throughout, and is not affected by the system code page.
 */
#include <windows.h>
#include <stdarg.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

#define SHIM_FAILURE 127

enum env_action { ENV_SET, ENV_DEFAULT, ENV_UNSET };

typedef struct {
  wchar_t *name;
  wchar_t *value;
  enum env_action action;
} env_op;

typedef struct {
  wchar_t *target;
  wchar_t **args;
  size_t arg_count;
  env_op *env;
  size_t env_count;
} shim_config;

typedef struct {
  wchar_t *data;
  size_t length;
  size_t capacity;
} wide_buffer;

typedef struct {
  const unsigned char *at;
  const unsigned char *end;
} json_reader;

static void write_error(const wchar_t *text) {
  HANDLE handle = GetStdHandle(STD_ERROR_HANDLE);
  DWORD mode;
  DWORD written;
  int bytes;
  char *utf8;
  if (handle == NULL || handle == INVALID_HANDLE_VALUE) return;
  if (GetConsoleMode(handle, &mode)) {
    WriteConsoleW(handle, text, (DWORD)wcslen(text), &written, NULL);
    return;
  }
  bytes = WideCharToMultiByte(CP_UTF8, 0, text, -1, NULL, 0, NULL, NULL);
  if (bytes <= 1) return;
  utf8 = (char *)malloc((size_t)bytes);
  if (utf8 == NULL) return;
  WideCharToMultiByte(CP_UTF8, 0, text, -1, utf8, bytes, NULL, NULL);
  WriteFile(handle, utf8, (DWORD)(bytes - 1), &written, NULL);
  free(utf8);
}

/* When the configuration is missing, the format is wrong, or the target cannot be started, write a line of reasons to exit with a fixed exit code of 127. */
static __declspec(noreturn) void fail(const wchar_t *format, ...) {
  wchar_t message[2048];
  va_list arguments;
  int prefix = _snwprintf_s(message, _countof(message), _TRUNCATE,
                            L"pixcode-preinstalled-entry-shim: ");
  va_start(arguments, format);
  _vsnwprintf_s(message + prefix, _countof(message) - (size_t)prefix, _TRUNCATE, format,
                arguments);
  va_end(arguments);
  wcsncat_s(message, _countof(message), L"\r\n", _TRUNCATE);
  write_error(message);
  ExitProcess(SHIM_FAILURE);
}

static void *checked_alloc(size_t size) {
  void *memory = calloc(1, size == 0 ? 1 : size);
  if (memory == NULL) fail(L"out of memory");
  return memory;
}

static void buffer_reserve(wide_buffer *buffer, size_t extra) {
  size_t needed = buffer->length + extra + 1;
  wchar_t *grown;
  if (needed <= buffer->capacity) return;
  buffer->capacity = needed * 2;
  grown = (wchar_t *)realloc(buffer->data, buffer->capacity * sizeof(wchar_t));
  if (grown == NULL) fail(L"out of memory");
  buffer->data = grown;
}

static void buffer_append_n(wide_buffer *buffer, const wchar_t *text, size_t count) {
  buffer_reserve(buffer, count);
  memcpy(buffer->data + buffer->length, text, count * sizeof(wchar_t));
  buffer->length += count;
  buffer->data[buffer->length] = L'\0';
}

static void buffer_append_char(wide_buffer *buffer, wchar_t value, size_t repeat) {
  buffer_reserve(buffer, repeat);
  while (repeat-- > 0) buffer->data[buffer->length++] = value;
  buffer->data[buffer->length] = L'\0';
}

/* Quotes follow the rules for CommandLineToArgvW: the backslash before the quote is doubled, and the quote itself is escaped. */
static void append_quoted_argument(wide_buffer *buffer, const wchar_t *argument) {
  const wchar_t *cursor;
  if (argument[0] != L'\0' && wcspbrk(argument, L" \t\n\v\"") == NULL) {
    buffer_append_n(buffer, argument, wcslen(argument));
    return;
  }
  buffer_append_char(buffer, L'"', 1);
  for (cursor = argument;; ++cursor) {
    size_t backslashes = 0;
    while (*cursor == L'\\') {
      ++cursor;
      ++backslashes;
    }
    if (*cursor == L'\0') {
      buffer_append_char(buffer, L'\\', backslashes * 2);
      break;
    }
    if (*cursor == L'"') {
      buffer_append_char(buffer, L'\\', backslashes * 2 + 1);
    } else {
      buffer_append_char(buffer, L'\\', backslashes);
    }
    buffer_append_char(buffer, *cursor, 1);
  }
  buffer_append_char(buffer, L'"', 1);
}

/* Skip the program name in GetCommandLineW, the rules are the same as the C runtime library parsing argv[0]. */
static const wchar_t *caller_arguments(void) {
  const wchar_t *cursor = GetCommandLineW();
  if (*cursor == L'"') {
    ++cursor;
    while (*cursor != L'\0' && *cursor != L'"') ++cursor;
    if (*cursor == L'"') ++cursor;
  } else {
    while (*cursor != L'\0' && *cursor != L' ' && *cursor != L'\t') ++cursor;
  }
  while (*cursor == L' ' || *cursor == L'\t') ++cursor;
  return cursor;
}

static wchar_t *config_path(void) {
  DWORD capacity = MAX_PATH;
  wchar_t *path;
  wchar_t *separator;
  wchar_t *extension;
  size_t stem;
  wchar_t *result;
  for (;;) {
    DWORD length;
    path = (wchar_t *)checked_alloc(capacity * sizeof(wchar_t));
    length = GetModuleFileNameW(NULL, path, capacity);
    if (length == 0) fail(L"cannot read own path (error %lu)", GetLastError());
    if (length < capacity) break;
    free(path);
    capacity *= 2;
  }
  separator = wcsrchr(path, L'\\');
  extension = wcsrchr(path, L'.');
  stem = (extension != NULL && (separator == NULL || extension > separator))
             ? (size_t)(extension - path)
             : wcslen(path);
  result = (wchar_t *)checked_alloc((stem + 6) * sizeof(wchar_t));
  memcpy(result, path, stem * sizeof(wchar_t));
  wcscpy_s(result + stem, 6, L".shim");
  free(path);
  return result;
}

static unsigned char *read_file(const wchar_t *path, size_t *size) {
  HANDLE file = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_DELETE, NULL,
                            OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
  LARGE_INTEGER length;
  unsigned char *data;
  DWORD read;
  if (file == INVALID_HANDLE_VALUE)
    fail(L"cannot open config %ls (error %lu)", path, GetLastError());
  if (!GetFileSizeEx(file, &length) || length.QuadPart > 16 * 1024 * 1024)
    fail(L"invalid config size: %ls", path);
  data = (unsigned char *)checked_alloc((size_t)length.QuadPart + 1);
  if (!ReadFile(file, data, (DWORD)length.QuadPart, &read, NULL) ||
      read != (DWORD)length.QuadPart)
    fail(L"cannot read config %ls (error %lu)", path, GetLastError());
  CloseHandle(file);
  *size = (size_t)length.QuadPart;
  return data;
}

static void json_skip_space(json_reader *reader) {
  while (reader->at < reader->end &&
         (*reader->at == ' ' || *reader->at == '\t' || *reader->at == '\r' || *reader->at == '\n'))
    ++reader->at;
}

static void json_expect(json_reader *reader, unsigned char value) {
  json_skip_space(reader);
  if (reader->at >= reader->end || *reader->at != value) fail(L"invalid config: expected '%c'", value);
  ++reader->at;
}

static int json_peek(json_reader *reader, unsigned char value) {
  json_skip_space(reader);
  return reader->at < reader->end && *reader->at == value;
}

static unsigned int json_hex4(json_reader *reader) {
  unsigned int value = 0;
  int index;
  if (reader->end - reader->at < 4) fail(L"invalid config: short \\u escape");
  for (index = 0; index < 4; ++index) {
    unsigned char digit = *reader->at++;
    value <<= 4;
    if (digit >= '0' && digit <= '9') value |= (unsigned int)(digit - '0');
    else if (digit >= 'a' && digit <= 'f') value |= (unsigned int)(digit - 'a' + 10);
    else if (digit >= 'A' && digit <= 'F') value |= (unsigned int)(digit - 'A' + 10);
    else fail(L"invalid config: bad \\u escape");
  }
  return value;
}

/* First decode the string into UTF-8 bytes, and then strictly convert it to wide characters; illegal UTF-8 is directly rejected. */
static wchar_t *json_string(json_reader *reader) {
  unsigned char *bytes;
  size_t length = 0;
  int count;
  wchar_t *result;
  json_expect(reader, '"');
  bytes = (unsigned char *)checked_alloc((size_t)(reader->end - reader->at) + 1);
  for (;;) {
    unsigned char value;
    if (reader->at >= reader->end) fail(L"invalid config: unterminated string");
    value = *reader->at++;
    if (value == '"') break;
    if (value < 0x20) fail(L"invalid config: control character in string");
    if (value != '\\') {
      bytes[length++] = value;
      continue;
    }
    if (reader->at >= reader->end) fail(L"invalid config: unterminated escape");
    value = *reader->at++;
    switch (value) {
      case '"': bytes[length++] = '"'; break;
      case '\\': bytes[length++] = '\\'; break;
      case '/': bytes[length++] = '/'; break;
      case 'b': bytes[length++] = '\b'; break;
      case 'f': bytes[length++] = '\f'; break;
      case 'n': bytes[length++] = '\n'; break;
      case 'r': bytes[length++] = '\r'; break;
      case 't': bytes[length++] = '\t'; break;
      case 'u': {
        unsigned int code = json_hex4(reader);
        if (code >= 0xDC00 && code <= 0xDFFF) fail(L"invalid config: lone surrogate");
        if (code >= 0xD800 && code <= 0xDBFF) {
          unsigned int low;
          if (reader->end - reader->at < 2 || reader->at[0] != '\\' || reader->at[1] != 'u')
            fail(L"invalid config: lone surrogate");
          reader->at += 2;
          low = json_hex4(reader);
          if (low < 0xDC00 || low > 0xDFFF) fail(L"invalid config: lone surrogate");
          code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
        }
        if (code == 0) fail(L"invalid config: NUL in string");
        /* The escaped UTF-8 will not be longer than the \uXXXX original text, and the buffer can be allocated according to the input length. */
        if (code < 0x80) {
          bytes[length++] = (unsigned char)code;
        } else if (code < 0x800) {
          bytes[length++] = (unsigned char)(0xC0 | (code >> 6));
          bytes[length++] = (unsigned char)(0x80 | (code & 0x3F));
        } else if (code < 0x10000) {
          bytes[length++] = (unsigned char)(0xE0 | (code >> 12));
          bytes[length++] = (unsigned char)(0x80 | ((code >> 6) & 0x3F));
          bytes[length++] = (unsigned char)(0x80 | (code & 0x3F));
        } else {
          bytes[length++] = (unsigned char)(0xF0 | (code >> 18));
          bytes[length++] = (unsigned char)(0x80 | ((code >> 12) & 0x3F));
          bytes[length++] = (unsigned char)(0x80 | ((code >> 6) & 0x3F));
          bytes[length++] = (unsigned char)(0x80 | (code & 0x3F));
        }
        break;
      }
      default: fail(L"invalid config: unknown escape");
    }
  }
  if (length == 0) {
    free(bytes);
    return (wchar_t *)checked_alloc(sizeof(wchar_t));
  }
  count = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, (const char *)bytes, (int)length,
                              NULL, 0);
  if (count <= 0) fail(L"invalid config: string is not UTF-8");
  result = (wchar_t *)checked_alloc(((size_t)count + 1) * sizeof(wchar_t));
  MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, (const char *)bytes, (int)length, result,
                      count);
  free(bytes);
  return result;
}

static int json_integer(json_reader *reader) {
  int value = 0;
  json_skip_space(reader);
  if (reader->at >= reader->end || *reader->at < '0' || *reader->at > '9')
    fail(L"invalid config: expected integer");
  while (reader->at < reader->end && *reader->at >= '0' && *reader->at <= '9') {
    if (value > 100000) fail(L"invalid config: integer too large");
    value = value * 10 + (*reader->at++ - '0');
  }
  return value;
}

/* Read the array item by item; the callback reads one item. */
static size_t json_array(json_reader *reader, void (*item)(json_reader *, void *), void *context) {
  size_t count = 0;
  json_expect(reader, '[');
  if (json_peek(reader, ']')) {
    ++reader->at;
    return 0;
  }
  for (;;) {
    item(reader, context);
    ++count;
    if (json_peek(reader, ',')) {
      ++reader->at;
      continue;
    }
    json_expect(reader, ']');
    return count;
  }
}

static void read_arg(json_reader *reader, void *context) {
  shim_config *config = (shim_config *)context;
  wchar_t **grown = (wchar_t **)realloc(config->args, (config->arg_count + 1) * sizeof(wchar_t *));
  if (grown == NULL) fail(L"out of memory");
  config->args = grown;
  config->args[config->arg_count++] = json_string(reader);
}

static void read_env(json_reader *reader, void *context) {
  shim_config *config = (shim_config *)context;
  env_op operation = {NULL, NULL, ENV_SET};
  wchar_t *action = NULL;
  env_op *grown;
  json_expect(reader, '{');
  for (;;) {
    wchar_t *key = json_string(reader);
    json_expect(reader, ':');
    if (wcscmp(key, L"name") == 0 && operation.name == NULL) operation.name = json_string(reader);
    else if (wcscmp(key, L"action") == 0 && action == NULL) action = json_string(reader);
    else if (wcscmp(key, L"value") == 0 && operation.value == NULL)
      operation.value = json_string(reader);
    else fail(L"invalid config: unexpected env field %ls", key);
    free(key);
    if (json_peek(reader, ',')) {
      ++reader->at;
      continue;
    }
    json_expect(reader, '}');
    break;
  }
  if (operation.name == NULL || operation.name[0] == L'\0' || wcschr(operation.name, L'=') != NULL)
    fail(L"invalid config: bad env name");
  if (action == NULL) fail(L"invalid config: env action missing");
  if (wcscmp(action, L"set") == 0) operation.action = ENV_SET;
  else if (wcscmp(action, L"default") == 0) operation.action = ENV_DEFAULT;
  else if (wcscmp(action, L"unset") == 0) operation.action = ENV_UNSET;
  else fail(L"invalid config: unknown env action %ls", action);
  if ((operation.action == ENV_UNSET) != (operation.value == NULL))
    fail(L"invalid config: env value does not match action for %ls", operation.name);
  free(action);
  grown = (env_op *)realloc(config->env, (config->env_count + 1) * sizeof(env_op));
  if (grown == NULL) fail(L"out of memory");
  config->env = grown;
  config->env[config->env_count++] = operation;
}

static void parse_config(const wchar_t *path, shim_config *config) {
  size_t size;
  unsigned char *data = read_file(path, &size);
  json_reader reader = {data, data + size};
  int version = -1;
  int have_args = 0;
  int have_env = 0;
  if (size >= 3 && data[0] == 0xEF && data[1] == 0xBB && data[2] == 0xBF) reader.at += 3;
  memset(config, 0, sizeof(*config));
  json_expect(&reader, '{');
  for (;;) {
    wchar_t *key = json_string(&reader);
    json_expect(&reader, ':');
    if (wcscmp(key, L"schemaVersion") == 0 && version < 0) version = json_integer(&reader);
    else if (wcscmp(key, L"target") == 0 && config->target == NULL)
      config->target = json_string(&reader);
    else if (wcscmp(key, L"args") == 0 && !have_args) {
      json_array(&reader, read_arg, config);
      have_args = 1;
    } else if (wcscmp(key, L"env") == 0 && !have_env) {
      json_array(&reader, read_env, config);
      have_env = 1;
    } else {
      fail(L"invalid config: unexpected field %ls", key);
    }
    free(key);
    if (json_peek(&reader, ',')) {
      ++reader.at;
      continue;
    }
    json_expect(&reader, '}');
    break;
  }
  json_skip_space(&reader);
  if (reader.at != reader.end) fail(L"invalid config: trailing data");
  if (version != 1) fail(L"unsupported config schemaVersion in %ls", path);
  if (config->target == NULL || !have_args || !have_env)
    fail(L"invalid config: target, args and env are required");
  free(data);
}

static void apply_environment(const shim_config *config) {
  size_t index;
  for (index = 0; index < config->env_count; ++index) {
    const env_op *operation = &config->env[index];
    BOOL ok = TRUE;
    if (operation->action == ENV_UNSET) {
      SetEnvironmentVariableW(operation->name, NULL);
      continue;
    }
    if (operation->action == ENV_DEFAULT) {
      /* Consistent with the POSIX entry ${NAME+x}: the variable is not overwritten if it exists (even if it is empty). */
      SetLastError(ERROR_SUCCESS);
      if (GetEnvironmentVariableW(operation->name, NULL, 0) != 0 ||
          GetLastError() != ERROR_ENVVAR_NOT_FOUND)
        continue;
    }
    ok = SetEnvironmentVariableW(operation->name, operation->value);
    if (!ok) fail(L"cannot set environment %ls (error %lu)", operation->name, GetLastError());
  }
}

/* The target has already received an interrupt on the same console; the shim simply continues to wait for the target to exit. */
static BOOL WINAPI on_console_control(DWORD type) {
  return type == CTRL_C_EVENT || type == CTRL_BREAK_EVENT;
}

int wmain(void) {
  shim_config config;
  wchar_t *path = config_path();
  wide_buffer command = {NULL, 0, 0};
  const wchar_t *rest = caller_arguments();
  size_t index;
  HANDLE job;
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits;
  STARTUPINFOEXW startup;
  SIZE_T attributes_size = 0;
  PROCESS_INFORMATION process;
  DWORD exit_code = SHIM_FAILURE;

  parse_config(path, &config);
  if (GetFileAttributesW(config.target) == INVALID_FILE_ATTRIBUTES)
    fail(L"target not found: %ls", config.target);
  apply_environment(&config);

  /* The target path does not contain quotation marks, and argv[0] must be enclosed in quotation marks as a whole. */
  buffer_append_char(&command, L'"', 1);
  buffer_append_n(&command, config.target, wcslen(config.target));
  buffer_append_char(&command, L'"', 1);
  for (index = 0; index < config.arg_count; ++index) {
    buffer_append_char(&command, L' ', 1);
    append_quoted_argument(&command, config.args[index]);
  }
  if (*rest != L'\0') {
    buffer_append_char(&command, L' ', 1);
    buffer_append_n(&command, rest, wcslen(rest));
  }

  /* The job is closed when the caller ends the shim, along with the target and its descendants; job handles are not inheritable. */
  job = CreateJobObjectW(NULL, NULL);
  if (job == NULL) fail(L"cannot create job object (error %lu)", GetLastError());
  memset(&limits, 0, sizeof(limits));
  limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof(limits)))
    fail(L"cannot configure job object (error %lu)", GetLastError());

  SetConsoleCtrlHandler(on_console_control, TRUE);

  memset(&startup, 0, sizeof(startup));
  startup.StartupInfo.cb = sizeof(startup);
  startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
  startup.StartupInfo.hStdInput = GetStdHandle(STD_INPUT_HANDLE);
  startup.StartupInfo.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE);
  startup.StartupInfo.hStdError = GetStdHandle(STD_ERROR_HANDLE);
  /*
   * The target is entered directly into the job when it is created, and it and the child processes it starts are within the job from the beginning.
   * Fix: Create target originally suspended, then AssignProcessToJobObject, then resume running. shim between creation and entry of the job
   * When terminated, the target remains in the pending state and is not within the job. No process will terminate or resume it. It always occupies the version directory.
   */
  InitializeProcThreadAttributeList(NULL, 1, 0, &attributes_size);
  startup.lpAttributeList = (LPPROC_THREAD_ATTRIBUTE_LIST)checked_alloc(attributes_size);
  if (!InitializeProcThreadAttributeList(startup.lpAttributeList, 1, 0, &attributes_size) ||
      !UpdateProcThreadAttribute(startup.lpAttributeList, 0, PROC_THREAD_ATTRIBUTE_JOB_LIST, &job,
                                 sizeof(job), NULL, NULL))
    fail(L"cannot attach job object to %ls (error %lu)", config.target, GetLastError());
  if (!CreateProcessW(NULL, command.data, NULL, NULL, TRUE,
                      EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT, NULL, NULL,
                      &startup.StartupInfo, &process))
    fail(L"cannot start %ls (error %lu)", config.target, GetLastError());
  CloseHandle(process.hThread);
  WaitForSingleObject(process.hProcess, INFINITE);
  if (!GetExitCodeProcess(process.hProcess, &exit_code)) exit_code = SHIM_FAILURE;
  CloseHandle(process.hProcess);

  /* Target normal end: Cancel "end on job close" and keep descendant processes it intentionally left in the background. */
  limits.BasicLimitInformation.LimitFlags = 0;
  SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof(limits));
  CloseHandle(job);
  /* Use ExitProcess directly to avoid the C runtime library from rewriting exit codes greater than INT_MAX (such as NTSTATUS). */
  ExitProcess(exit_code);
}
