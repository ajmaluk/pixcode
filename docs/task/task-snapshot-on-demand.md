# Task Snapshot Load on demand (first issue)

## Background

When the remote control of the mobile phone opened the historical mission for the first time, it was the first time that the mobile phone was used for the first time.`getTaskSnapshot` Back to the whole file before. `messages`, when the history is longer, the first screen will be clearly waiting (transmitting, JSON This is the first time that the project has been implemented.

## Current change

- `IPixCodeTaskService.getTaskSnapshot` Supports optional parameters:`messageLimit?: number`
- \_Other Organiser PixCode Ask snapshot to assemble `messages` Do tail cut:
  - Do Not Pass `messageLimit`: maintain existing full-scale behaviour
  - `messageLimit <= 0`\_Other Organiser
  - `messageLimit > 0`: Returned recently `messageLimit` Message

## Client enabler policy (first phase)

- Web remote control scene enabled only:`messageLimit = 100`
- The desktop end and non-discretionally controlled scene will not pass the parameter by default, and behaviour will remain the same

## Compatibility

- New parameter is optional, without prejudice to the existing caller
- The old caller can continue without modification

## Follow-up recommendations

- Add page break interfaces for historical messagescursor/beforeId)
- UI Chat List Add Loading Early Messages entry
- Gradually switch the desktop end to as-needed load (greyscale)
