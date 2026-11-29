# Connection Wizard case wrongly used the project creation portal

Status: done

## Causes and rehabilitation

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5` , the project area is created by `ProjectConnection` Just choose Host, then enter. `RemoteProjectPicker`. Sets the page " New Connection " is the independent wizard that keeps the three-screen directory steps. Old `boundary` Case connected to shared project entry, but continues to wait for the old wizard `remote-boundary-hint`, therefore, the false tip is missing.

Batch `r3-server-20261011101534847-c8a52a` and `r3-server-20261011102656782-52518d` , instead of the base page that the case is about to verify. Refurbish the portal that allows the wizard to set the specified visible selection and continue with the real directory selection, project preservation and new task flow within the project; Normal SSH Business case maintains the project portal.

## Recheck with Borders

- The regression test first proves that the old helper ignored the entry selection, remained on the project path and was repaired and passed.
- `r3-server-20261011104332183-3a0c00` It's... `boundary-ack.json` The first description of the text, the A item, the actual record `secondProjectHintAbsent=true`; Onboarding version maintained as 2.
- The missing original hint is not a business flaw in setting up the connection wizard. Whether the new version of the project path is also subject to the same description being discussed as a stand-alone product, and this round does not use the old case entry error to modify business or delete hints.
- Full case still FAIL: Save connection without proof after cold restart. See[Question 11](11-ssh-credential-missing-after-restart.md). Do not describe the first half as a whole case PASS.
