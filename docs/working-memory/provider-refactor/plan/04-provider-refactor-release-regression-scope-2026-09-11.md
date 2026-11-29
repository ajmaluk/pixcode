# Model Provider reconstructed the overhead regression range (2026-09-11)

> State: to be executed
>
> The following is a list of the current and most recent publications by the Ministry of Culture, Culture and Tourism of the Republic of Moldova. `staging_backup @ 790884b1ce` `b8499d8b2a`

This reconstruction has not yet been updated, and this article is the cumulative updated regression range of the entire reconstruction, not a recent list of additions to the batch of modifications. All check contents of [The previous version of Regression](./03-provider-refactor-release-regression-scope.md) continue to be retained and the changes and synchronization features from old staging are added; there is no reason to remove development or testrecord.

The following are the product features and key scenarios, not detailed cases, nor does it represent the approval. The following staging is followed by new changes, continuue adding to the same list.

## 1. Modelsettingspage

- Checkpages are entered, refreshed, different window sizes, and the lists are rolled independently and full displayed by the provider and model more often.
- The checkprovider and model name changes, sort, activate and delete, including the situation of drag to the list edge.
- Checkproviderdisable, state prompt when configuration is incomplete and ready, and configure after reenable retains.
- Checkinput box automatically save, continuous edit, save feedback, failureretry and prompt close, notice banner shading and cutting.

## 2. Add and configure providers

- Check the IP spectrum with other providers, group templates, add custom additions and repeated additions, name differentiation, isolation and sorting.
- Check the first time you use a page's account login and manual API Key configuration, and the default model after configuration with first shipment.
- Using the Common API and Coding Plan API, check the name, logo, address, API format, model list, and get the Key entry point and the actual chat.
- Check manually to fill in the individual or team plan Key, use without loginaccount, and access to the entry point after filling in the Key.
- Check configuration separation between different providers, and feedback when configuration is incomplete, name repetition, address error and deleteprovider.

## 3. Add and editmodel configuration

- Check adds with editmodel, modifies model ID, switches for smart configuration, and underlying configuration of unknown models.
- Check the single changes, modify the markup and restore under Smart Configuration; close the manual configuration completeness check.
- Check the context, maximum output, input type, modelcapability and logical configuration of edit and save.
- Check the parameters mapped by the logic, input and error cues, and the content after the cancellation and reopening.

## 4. Upgrade, roll back and retain data

- From the old version of the upgrade, check the configuration, model, order and selection of the customprovider, as well as the session, scheduled task and time-to-time tasks.
- First boot after checkupgrade, the old model name, the size of the write and reasoning level, and the use of the continuum after restarting.
- After the check-in configuration update, there are reservations for providers, new models, default configurations and user modifications.
- Check back the old version, continue using the re-upgrade after the re-upgrade, cover the content of the previous and new versions of the create.
- Modelselection fails; re-selection is acceptable; session and task content must be open, so that there is no readexception due to a lack of model configuration.
- Checkconfiguration is missing or damaged, does not log in or is temporarily unavailable when the provider is not in operation, restores with prompt, does not affect other providers, or erases history content incorrectly.

## 5. The smart spectrum account and plan

- Check Z.AI and account provider logins, logs out, logs back and restarts the store, and experience, personal and team plans, page, quota and usage.
- Checkplan and team switches, again selectioncurrentplan, and model lists, provider switches and state prompts.
- Edit, sort, turn off, connectontest and live chat the checkplan model.
- Check not open, get credential failure, plan failure and refresh failure tips, retry and switch manually.
- Check experience plan for success, failure and repeat recovery, and upgradepurchase, reset, refresh from the official website after the application is returned.
- Checkmodel request triggeraccountverify when checking the checkmodel request, verifyfailure and use of the completed continuum.

## 6. Start and switch workspace

- When cold-starting or just opening openlocalworkspace, immediately check the model list, defaultselection, new task creation and first send.
- Retry and restore after checkmodelloadingfailure.
- Check the change of workspace, restart the application and model selection after the restoretask, to avoid the interaction of different workspaces.

## 7. Model selection in regular chats

- Check the initial task default model, switch providers, model and logic levels, and whether the interface of current and subsequent messages is consistent with actual use.
- Additional instructions in the check run to cover the original model and replacement model respectively; observe model configuration, output style adjustment, and continuous execution.
- Check continuous sending, queue, stop, reset, attachment sending, editmessage, branch session and side chat.
- check the continuous execution of the changes before the change, with the operation under full control, permission approval and rejection.
- Check the selection of the model with the same name under different providers, use and restart the restore, and instructions for modeldisable, providerdelete or plan changes.
- Check modify the configuration to prevent accidental interruption of a task already running or removal of the original session content.

## 8. API format and model capability

- It covers Messages, Chat Completions, Responses, three types of APIs, recent new models and old models still in use, and check the actual request and model switching.
- Check level reasoning, close reasoning, unclose reasoning models, tool calls and structured outputs, and cross-modelcontinue conversations have already occurred.
- Check images, videos, PDFs, system messages in native network and conversation, and tips when not supporting the corresponding capability; note the difference between ordinary API and plancapability.
- Check the context, max outputs, over-the-top prompt and output interrupt continuum generation, and compression continuum chat with restore restore.
- Checkauthentication failure, limit flow, blank response, flow interrupt, network restore, retry and cancellation, not repeating the completed operations.

## 9. Modelconnectiontest

- It covers the Common Key, the Manual Plan Key, and the Experience, Personal, and Team account plans, including instant test after saveconfiguration.
- Checksuccess, failure, retry and close tips, model names and feedback.
- Check cannot close the logical model, and connectontest in remote workspace.

## 10. Use statistics and quotas to prompt

- Check the total, details, screening and history model record of statistics.
- Check the planquota of the chat area and the sidebar, the usage of context, reset reminders and quotas inadequacies, and note the repetition of reminders.
- Check the updates after switching accounts, models or workspaces, and the continuity of the record before and after the upgrade.

## 11. Memory function

- Check memory read, model used in extraction and sorting, and continuous use after restarting.
- Check the change of chat model, multiple tasks running simultaneously, and the prompting and normal chat after memory request failure.

## 12. Generate headings and submit information

- The first time a checktask title is generated, fails, slow response and reactivity, and automatic generations occur simultaneously with manual user renaming.
- check for permanent changes, generate, cancel and fail submissions when larger changes occur, and retain the content already filled in.
- The work space changes continuum changes during the check-submit information generation.
- The model covers different models, and contains models that cannot be closed to reason.

## 13. Goal

- Checkcreate, replace, remove and restart the title, and generate it.
- Check the logical level, outputlimit, and success, failure, cancellation and retry of verification.
- Check if the title, veriyresult and targetstate match after switching models or rapidly changing targets.

## 14. Repo Wiki

- Check model selection, start generating, run for a long time, cancel, fail and generate again.
- The check generates modeloutputlimit and no longer requires a separate selectionoutput budget.
- check old Wiki configuration, see or continue generating after restarting, and separate model use from configuration when switching projects and changing Wiki settings.

## 15. Sub-intelligence and Background Tasks

- Check built-in with custom sub-smartphone designated model and successor model, and reasoning level.
- After the user has already had a sub-smartphone configuration upgrade, the configuration content and the prompt word are retained.
- Check the parent task parallel to the task switch, and the display and use of the back-end smart body, back-end command, start, stop, notification and restart.
- Continue sending messages or switching tasks while the check backstage task is running.
- Permissionconfirm, query and continue execution in the checktask, without affecting the model selection of the parent task.

## 16. Hooks, MCP and Plugintool

- Check blocks, adds information, bugs and continuous execution after the tool is completed.
- Check MCP connection, login and version compatible, and plugins, built-in tools for calling and error under different API formats, including plan-related tools.
- Checkpermissionconfirm, reject and retry, and use of tools after changing models.

## 17. Scheduled task

- Checkcreate, edit, activate, run to the point, miss execution and historyrecord, and the task title after execution.
- Checkmodel with save of the rational level, and old taskgrade and restart operation.
- The checkmodel downline, providerdelete, plan failure and follow-up instructions when performing the failure do not affect the normal selection of the chat.

## 18. The time to cook

- Checkcreateentry points, plan and quota restrictions, and create, model selection, wait, schedule, execute, cancel, see results and re-execute.
- Personal and team plans for Z.AI, account providers, and checkupgrade are used before, during, and after upgrades, records, states, and continues.
- Check model downline, login expiration, plan failure, insufficient quota and network exception tips and restore, without changing the normal chat model selection.
- Check remote workspace and enter point and task on mobile devices.

## 19. Bot

- Start and complete the task using a configured flyer, Telegram, etc. and check the upgrades to the original Bot configuration and bindingtask, restart and restore.
- Checkbinding has sessions, modified model and reasoning levels, and restore bindingtask has been deleted.
- Check the compatibility of the bot with the desktop when viewing the same session, model selection, content and task state.
- Checktask start, terminal event, final reply and error prompt, and flow replies, progress and terminal output on the same card.
- Check multiple choice questions, custom answers, permissionconfirm, and the completed card status.

## 20. Remote workspace

- Check the first connection after the use of the local account, provider and default model in the remote, and the first start after the remote installation, upgrade.
- After checking the locallogin, withdrawing or modifying the modelsettings, update and continue the connection remote chat.
- Check configurationsyncfailure, remotewritefailure, disconnect, reconnect and remote restart, and multiple workspaces on the same remote.
- Checklocal and the different remote accounts, providers, tasks and model selection are not used in conjunction.

## 21. Multi-end display and operation

- Check the model settings, lists, selections, tip-taking and taskstores in desktop, local web and mobile remote controls.
- Checklocal switches to remote workspace, desktop and mobile operation of the same task, and continuous use after the phone is disconnected.
- The program covers narrow windows, shallow topics, Chinese and Chinese input methods.
- Check the login, exit, default model, display model and sub-smart body of CLI, and use in TUI and script tasks.
- Check help, version, etc. CLI commands that do not depend on the model.

## 22. Official packaging for installation

- The user directory is installed, started, logged in, added providers, selected templates and first chatted.
- From the previous official version of the installation, check the original login, provider configuration, default model and already existing task, and continue sending.
- Providers, models and icons in the macOS, Windows, Linux installation packages, as well as installation, upgrade, unload and reinstall.
- Check installation permission prompt, install failure feedback, and start the application under different installation modes.
- Check the official login or purchase plan to trigger the app, account refresh, update and use after the desktop is aligned with the Web version.

## 23. Sessionshare and import

- Checkselection has completed content, releaseshare, permissionsettings, cancellation and failureeretry, and the task and switch session are also covered.
- The correct text in checkshare, user attachments and generating files, and hints of missing, oversized or non-shared content.
- Check browser view, login access, applications that call up a continuous chat with import, and view and open import files.
- Checklocal and remote workspace for supportshare, avoiding sharing selection sequences for different tasks.

## 24. Plugin management, browser and computer control

- The configuration of the checkplugin is maintained after installation, activation, update prompt, update, unloading and restart.
- Check browser dialog, window size, task switching and localfileopen, and no state between different tasks.
- Check the system authorization of the computer controlled, start and restore, and the range of available in parent tasks, background tasks and remote workspace.
- Check the use of stoptask, application restart and plugin update continuous when the relevant tool is running.

## 25. Workspacedisplay and filestore

- Checkworkspace sidebars, independent panels, terminals, drag adjustments, and window borders and menus for different systems.
- Checkmessage, toolresult, media preview and fileopen, containing both long content and large files.
- In the checktask, the file changes record, backs up and restores, and the prompt for insufficient disk space, too big a file.
- Check the integrity of the content and response to the task and workspace when switching over.

## 26. Resource management and storage cleanup

- Check resource management entry points, CPU and memory displays, and updates after the task and plugin are turned on.
- Checkdiskusagescan, classify, cancel, refresh and cleanupconfirm
- The checkcleanup range and protection tips, confirmationsession, tasks, configurations and files still to be used will not be deleted incorrectly.
- checkscan chat with normal chat during cleanup, windowclose and reopen.

## 27. Error feedback and checking information

- Check model, tool and task failure error summaries, details, retry and feedback entry points.
- Checkstop, except after the state of withdrawal and restarting the restore, to avoid failing the restored task continuous display.
- Check diagnostic information and volume record correspond to actual tasks and models, without exposing Key or private credentials.
