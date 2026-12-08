window.__ModuleLoader__.load({
  id: '@vfvrpq/dsh-baton',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Locale namespace owned by this plugin. */
    const NS = 'baton'
    /** npm package identity, shown in the settings row. */
    const PACKAGE_NAME = '@vfvrpq/dsh-baton'
    /** Host slot: the full-width row directly above the composer card. */
    const SLOT = 'conversation.input.dock'
    /** Our own cell key; never reuse a shipped id. */
    const ENTRY_ID = 'baton'
    /** Position between the goal dock (10) and the queue dock (20). */
    const ORDER = 15
    /** Settings → General row that mirrors the master switch. */
    const SETTINGS_SLOT = 'settings.general.item'
    const SETTINGS_ID = 'baton'
    const SETTINGS_ORDER = 31
    /** Host endpoints owned by this plugin. */
    const PREDICT_PATH = '/baton/predict'
    const FEEDBACK_PATH = '/baton/feedback'
    const PREFS_PATH = '/baton/prefs'
    /** Same-origin scripted-call proof the Host requires on POST. */
    const CSRF_HEADER = 'x-dsh-baton'
    /** How long a "disabled" answer suppresses further calls. */
    const DISABLED_TTL_MS = 10 * 60 * 1000
    /** Request modes: `view` replays the Host cache, `refresh` forces a reroll. */
    const MODE_VIEW = 'view'
    const MODE_REFRESH = 'refresh'
    const MODE_GENERATE = 'generate'

    const DICTS = {
      en: {
        kindVerify: 'VERIFY',
        kindNext: 'NEXT',
        kindFix: 'FIX',
        accept: 'Insert this candidate',
        dismiss: 'Dismiss this batch',
        another: 'Another batch',
        thinking: 'Asking for another batch…',
        footerNote: 'next-step candidates',
        settingsTitle: 'Next-step candidates',
        settingsDescription:
          'Three different next messages above the composer after a reply. One extra model call per batch; nothing enters the transcript.',
        settingsUnavailable: 'Available once the Host plugin is running.',
      },
      zh: {
        kindVerify: '核查',
        kindNext: '推进',
        kindFix: '纠偏',
        accept: '填入这条候选',
        dismiss: '忽略本批',
        another: '换一批',
        thinking: '换一批中…',
        footerNote: '下一步候选',
        settingsTitle: '下一步候选',
        settingsDescription: '助手回复后在输入框上方给三条不同走法的下一条消息。每批一次模型调用，不进会话记录。',
        settingsUnavailable: '宿主插件运行后可用。',
      },
    }

    // Width/positioning copies the shipped dock rows so this panel lines up
    // with the composer card instead of guessing an inset.
    const STYLE = {
      root: {
        boxSizing: 'border-box',
        flex: 'none',
        width:
          'calc(100% - var(--dsh-composer-side-clearance) - var(--dsh-composer-side-clearance) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset))',
        maxWidth:
          'calc(var(--dsh-composer-card-max-width) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset))',
        margin: '0 auto',
        overflow: 'hidden',
        borderRadius: 'var(--dsw-radius-lg)',
        background: 'var(--dsw-specific-menu)',
        boxShadow: 'var(--dsw-elevation-panel)',
      },
      body: {
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
        padding: '4px 0',
      },
      candidate: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        width: '100%',
        padding: '3px 12px',
        border: 'none',
        background: 'none',
        cursor: 'pointer',
        font: 'inherit',
        textAlign: 'left',
      },
      kind: {
        flex: 'none',
        width: '34px',
        fontSize: '10px',
        lineHeight: '16px',
        letterSpacing: '.04em',
        color: 'var(--dsw-alias-label-tertiary)',
      },
      text: {
        flex: 'auto',
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        fontSize: '13px',
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      keycap: {
        flex: 'none',
        minWidth: '16px',
        textAlign: 'center',
        padding: '0 4px',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 'var(--dsw-radius-sm, 4px)',
        fontSize: '10px',
        lineHeight: '14px',
        color: 'var(--dsw-alias-label-tertiary)',
      },
      keycapTab: {
        flex: 'none',
        minWidth: '26px',
        textAlign: 'center',
        padding: '0 5px',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 'var(--dsw-radius-sm, 4px)',
        fontSize: '10px',
        lineHeight: '14px',
        letterSpacing: '.02em',
        color: 'var(--dsw-alias-label-tertiary)',
      },
      footer: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '2px 12px 4px',
      },
      hint: {
        flex: 'auto',
        fontSize: '11px',
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-tertiary)',
      },
      iconButton: {
        flex: 'none',
        padding: '2px 4px',
        border: 'none',
        borderRadius: '4px',
        background: 'none',
        cursor: 'pointer',
        font: 'inherit',
        fontSize: '12px',
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-tertiary)',
      },
      busyIconButton: {
        flex: 'none',
        padding: '2px 4px',
        border: 'none',
        borderRadius: '4px',
        background: 'none',
        cursor: 'default',
        font: 'inherit',
        fontSize: '12px',
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-tertiary)',
        opacity: 0.4,
      },
      settingsRow: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '16px 0',
        borderBottom: '.5px solid var(--dsw-alias-border-l2)',
      },
      settingsText: {
        display: 'flex',
        flexDirection: 'column',
        flex: '1',
        gap: '4px',
        minWidth: 0,
        paddingRight: '48px',
      },
      settingsTitleRow: {
        display: 'flex',
        alignItems: 'baseline',
        flexWrap: 'wrap',
        gap: '8px',
      },
      settingsTitle: {
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '14px',
        fontWeight: 400,
        lineHeight: '22px',
      },
      settingsDesc: {
        color: 'var(--dsw-alias-label-tertiary)',
        fontSize: '12px',
        fontWeight: 400,
        lineHeight: '18px',
      },
      settingsMeta: {
        color: 'var(--dsw-alias-label-tertiary)',
        fontSize: '11px',
        fontWeight: 400,
        lineHeight: '16px',
        fontFamily: 'var(--dsw-font-mono, ui-monospace, monospace)',
      },
      switchTrack: {
        boxSizing: 'border-box',
        flex: 'none',
        position: 'relative',
        width: '20px',
        height: '10px',
        padding: 0,
        border: 0,
        borderRadius: '5px',
        cursor: 'pointer',
        transition: 'background-color .12s var(--ds-ease-in-out)',
      },
      switchThumb: {
        position: 'absolute',
        top: '2px',
        left: '2px',
        width: '6px',
        height: '6px',
        borderRadius: '50%',
        background: 'var(--dsw-alias-bg-layer-1)',
        transition: 'transform .12s var(--ds-ease-in-out)',
      },
    }

    /**
     * Browser-side caller for the Host endpoints.
     *
     * @returns {{
     *   request: (sessionId: string, signal: AbortSignal, mode?: string) => Promise<Array<{text: string, kind: string}> | null>,
     *   feedback: (action: 'accept' | 'dismiss', sessionId: string, item?: {text: string, kind: string}) => Promise<void>,
     *   prefs: (signal: AbortSignal) => Promise<{ enabled: boolean, entryId: string | null } | null>,
     *   clearDisabled: () => void,
     * }} caller.
     */
    function createBatonClient() {
      let disabledUntil = 0

      /**
       * @param {string} path endpoint.
       * @param {Record<string, unknown>} payload body.
       * @param {AbortSignal} [signal] cancellation.
       * @returns {Promise<any>} decoded result, or undefined on any failure.
       */
      async function post(path, payload, signal) {
        let response
        try {
          response = await fetch(new URL(path, window.location.origin), {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', [CSRF_HEADER]: '1' },
            body: JSON.stringify(payload),
            signal,
          })
        } catch {
          return undefined
        }
        if (signal?.aborted === true) return undefined
        if (response.status === 403 || response.status === 405) return undefined
        try {
          return await response.json()
        } catch {
          return undefined
        }
      }

      return {
        clearDisabled() {
          disabledUntil = 0
        },
        async request(sessionId, signal, mode = MODE_GENERATE) {
          if (Date.now() < disabledUntil) return null
          const body = mode === MODE_GENERATE ? { sessionId } : { sessionId, mode }
          const result = await post(PREDICT_PATH, body, signal)
          if (result === null || typeof result !== 'object' || result.ok !== true) return null
          const value = result.value
          if (value === null || typeof value !== 'object') return null
          if (value.enabled === false) {
            disabledUntil = Date.now() + DISABLED_TTL_MS
            return null
          }
          if (!Array.isArray(value.items)) return null
          const items = value.items
            .filter((item) => item !== null && typeof item === 'object' && typeof item.text === 'string' && item.text.trim() !== '')
            .slice(0, 3)
            .map((item) => ({ text: item.text, kind: typeof item.kind === 'string' ? item.kind : 'next' }))
          return items.length > 0 ? items : null
        },
        async feedback(action, sessionId, item) {
          const payload = { action, sessionId }
          if (item !== undefined) payload.item = { text: item.text, kind: item.kind }
          await post(FEEDBACK_PATH, payload)
        },
        async prefs(signal) {
          const result = await post(PREFS_PATH, {}, signal)
          if (result === null || typeof result !== 'object' || result.ok !== true) return null
          const value = result.value
          if (value === null || typeof value !== 'object') return null
          return {
            enabled: value.enabled === true,
            entryId: typeof value.entryId === 'string' && value.entryId !== '' ? value.entryId : null,
            version: typeof value.version === 'string' ? value.version : '',
          }
        },
      }
    }

    /**
     * One candidate panel above the composer.
     *
     * @param {object} props slot entry kit plus the plugin-owned `runtime`.
     * @returns {import('react').ReactElement | null} the panel, or null.
     */
    function CandidateRow({ sessionId, inputActions, useInput, useSessionStatus, runtime, t }) {
      const draft = useInput((state) => state?.draft ?? '')
      const attachmentCount = useInput((state) => state?.attachmentIds?.length ?? 0)
      const phase = useInput((state) => state?.phase ?? 'plain')
      const running = useSessionStatus((state) => state?.get(sessionId)?.running === true)
      // `phase` guards the submit window: the draft empties before the turn
      // starts, and a stale batch must not flash back in that gap.
      const idleEmpty = !running && draft === '' && attachmentCount === 0 && phase === 'plain'

      const [items, setItems] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [rerolling, setRerolling] = React.useState(false)
      const [version, setVersion] = React.useState('')
      const abortRef = React.useRef(null)
      const previousRunning = React.useRef(running)
      const previousIdleEmpty = React.useRef(false)
      const dismissedRef = React.useRef(false)
      const lastItemsRef = React.useRef(null)

      const abort = React.useCallback(() => {
        if (abortRef.current !== null) {
          abortRef.current.abort()
          abortRef.current = null
        }
      }, [])

      // A batch belongs to one turn and one session: invalidate on either.
      React.useEffect(() => {
        setItems(null)
        lastItemsRef.current = null
        dismissedRef.current = false
      }, [sessionId])

      // The footer identifies the package with its running version; ask once
      // per mount and keep the label stable if the call fails.
      React.useEffect(() => {
        let alive = true
        const controller = new AbortController()
        runtime.prefs(controller.signal).then((value) => {
          if (alive && value !== null && typeof value.version === 'string') setVersion(value.version)
        })
        return () => {
          alive = false
          controller.abort()
        }
      }, [runtime])

      React.useEffect(() => {
        if (!running) return
        setItems(null)
        setBusy(false)
        setRerolling(false)
        lastItemsRef.current = null
      }, [running])

      // Abort as soon as the panel is no longer wanted.
      React.useEffect(() => {
        if (idleEmpty) return
        abort()
        setItems(null)
      }, [idleEmpty, abort])

      React.useEffect(() => () => abort(), [abort])

      const request = React.useCallback(
        (mode = MODE_GENERATE) => {
          abort()
          const controller = new AbortController()
          abortRef.current = controller
          setBusy(true)
          runtime
            .request(sessionId, controller.signal, mode)
            .then((value) => {
              if (abortRef.current !== controller) return
              abortRef.current = null
              setBusy(false)
              setRerolling(false)
              if (value !== null) {
                lastItemsRef.current = value
                setItems(value)
              }
            })
            .catch(() => {
              if (abortRef.current === controller) {
                abortRef.current = null
                setBusy(false)
                setRerolling(false)
              }
            })
        },
        [abort, runtime, sessionId],
      )

      // One trigger for every moment a batch may show:
      //   - a turn just ended -> generate (a Host cache hit keeps it free)
      //   - the draft became empty again, or the row mounted on an idle session
      //     -> restore what we hold, else ask the Host to replay / fill.
      // An explicit Esc/✕ suppresses re-showing until the next turn starts.
      React.useEffect(() => {
        const wasRunning = previousRunning.current
        const wasIdleEmpty = previousIdleEmpty.current
        previousRunning.current = running
        previousIdleEmpty.current = idleEmpty
        if (running) {
          dismissedRef.current = false
          return
        }
        if (!idleEmpty || dismissedRef.current) return
        if (wasRunning) {
          request(MODE_GENERATE)
          return
        }
        if (!wasIdleEmpty) {
          if (lastItemsRef.current !== null) setItems(lastItemsRef.current)
          else request(MODE_VIEW)
        }
      }, [running, idleEmpty, request])

      const visible = items !== null && items.length > 0 && idleEmpty

      const accept = React.useCallback(
        (item) => {
          if (item === null || item === undefined || rerolling) return
          const actions = inputActions ?? {}
          abort()
          if (typeof actions.captureInsertion === 'function' && typeof actions.insertText === 'function') {
            const span = actions.captureInsertion()
            if (actions.insertText(item.text, span) && typeof actions.persistDraft === 'function') actions.persistDraft()
          }
          runtime.feedback('accept', sessionId, item)
          setItems(null)
        },
        [abort, inputActions, rerolling, runtime, sessionId],
      )

      const dismiss = React.useCallback(() => {
        dismissedRef.current = true
        abort()
        runtime.feedback('dismiss', sessionId)
        setItems(null)
      }, [abort, runtime, sessionId])

      const reroll = React.useCallback(() => {
        if (busy) return
        dismissedRef.current = false
        setRerolling(true)
        request(MODE_REFRESH)
      }, [busy, request])

      React.useEffect(() => {
        if (!visible) return undefined
        /** Bubble-phase guard: only claim keys when this panel actually handles them. */
        const onKeyDown = (event) => {
          if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229) return
          const path = typeof event.composedPath === 'function' ? event.composedPath() : []
          const insideComposer = path.some(
            (node) => node instanceof Element && typeof node.closest === 'function' && node.closest('[data-composer-card]') !== null,
          )
          if (!insideComposer) return

          if (event.key === 'Escape') {
            event.preventDefault()
            dismiss()
            return
          }
          if (event.key === 'Tab') {
            if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
            event.preventDefault()
            accept(items?.[0])
            return
          }
          if ((event.key === '1' || event.key === '2' || event.key === '3') && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
            const index = Number(event.key) - 1
            if (items !== null && index < items.length) {
              event.preventDefault()
              accept(items[index])
            }
          }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [visible, accept, dismiss, items])

      if (!visible) return null

      const acceptLabel = typeof t === 'function' ? t('accept') : 'accept'
      const dismissLabel = typeof t === 'function' ? t('dismiss') : 'dismiss'
      const anotherLabel = typeof t === 'function' ? t('another') : 'another'
      const thinkingLabel = typeof t === 'function' ? t('thinking') : '…'
      const footerNote = typeof t === 'function' ? t('footerNote') : 'Baton'

      const kindLabel = (kind) => {
        const key = kind === 'verify' ? 'kindVerify' : kind === 'fix' ? 'kindFix' : 'kindNext'
        if (typeof t === 'function') {
          const value = t(key)
          if (typeof value === 'string' && value !== key) return value
        }
        return kind.toUpperCase()
      }

      const rows = (items ?? []).map((item, index) =>
        h(
          'button',
          {
            key: `${index}:${item.text}`,
            type: 'button',
            title: item.text,
            'aria-label': acceptLabel,
            disabled: rerolling,
            style: STYLE.candidate,
            onMouseDown: (event) => event.preventDefault(),
            onClick: () => accept(item),
          },
          h('span', { style: STYLE.kind }, kindLabel(item.kind)),
          h('span', { style: STYLE.text }, rerolling ? thinkingLabel : item.text),
          index === 0 ? h('kbd', { style: STYLE.keycapTab, 'aria-hidden': true }, 'Tab') : null,
          h('kbd', { style: STYLE.keycap, 'aria-hidden': true }, String(index + 1)),
        ),
      )

      return h(
        'div',
        { style: STYLE.root, 'data-dsh-baton': 'ready' },
        h('div', { style: STYLE.body }, rows),
        h(
          'div',
          { style: STYLE.footer },
          h(
            'span',
            { style: STYLE.hint },
            `@vfvrpq/dsh-baton${version === '' ? '' : `@${version}`} · ${footerNote}`,
          ),
          h(
            'button',
            {
              type: 'button',
              title: anotherLabel,
              'aria-label': anotherLabel,
              'data-dsh-baton-reroll': busy ? 'busy' : 'idle',
              disabled: busy,
              style: busy ? STYLE.busyIconButton : STYLE.iconButton,
              onMouseDown: (event) => event.preventDefault(),
              onClick: reroll,
            },
            '↻',
          ),
          h(
            'button',
            {
              type: 'button',
              title: dismissLabel,
              'aria-label': dismissLabel,
              style: STYLE.iconButton,
              onMouseDown: (event) => event.preventDefault(),
              onClick: dismiss,
            },
            '✕',
          ),
        ),
      )
    }

    /**
     * Settings → General row mirroring the master switch.
     *
     * @param {{ t: Function, runtime: object, configForms: object | undefined }} props row kit.
     * @returns {import('react').ReactElement} the row.
     */
    function GeneralRow({ t, runtime, configForms }) {
      const [status, setStatus] = React.useState('loading')
      const [enabled, setEnabled] = React.useState(false)
      const [entryId, setEntryId] = React.useState(null)
      const [version, setVersion] = React.useState('')
      const [pending, setPending] = React.useState(false)

      React.useEffect(() => {
        const controller = new AbortController()
        let cancelled = false
        runtime.prefs(controller.signal).then((value) => {
          if (cancelled) return
          if (value === null) {
            setStatus('unavailable')
            return
          }
          setEnabled(value.enabled)
          setEntryId(value.entryId)
          setVersion(value.version)
          setStatus(value.entryId === null ? 'unavailable' : 'ready')
        })
        return () => {
          cancelled = true
          controller.abort()
        }
      }, [runtime])

      React.useEffect(() => {
        if (status !== 'ready' || entryId === null || configForms === undefined) return undefined
        const form = configForms.get(entryId)
        const read = () => {
          const value = form.getSnapshot()?.value
          if (value === undefined) return
          setEnabled(value.enabled === true)
        }
        read()
        return form.subscribe(read)
      }, [status, entryId, configForms])

      const toggle = () => {
        if (pending) return
        if (status !== 'ready' || entryId === null || configForms === undefined) return
        const next = !enabled
        setEnabled(next)
        setPending(true)
        runtime.clearDisabled()
        Promise.resolve(configForms.get(entryId).set('enabled', next)).finally(() => setPending(false))
      }

      const usable = status === 'ready' && configForms !== undefined
      const description = usable ? t('settingsDescription') : t('settingsUnavailable')

      return h(
        'div',
        { style: STYLE.settingsRow },
        h(
          'div',
          { style: STYLE.settingsText },
          h(
            'div',
            { style: STYLE.settingsTitleRow },
            h('span', { style: STYLE.settingsTitle }, t('settingsTitle')),
            h('span', { style: STYLE.settingsMeta }, `${PACKAGE_NAME}${version === '' ? '' : ` · v${version}`}`),
          ),
          h('div', { style: STYLE.settingsDesc }, description),
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'switch',
            'aria-checked': enabled,
            'aria-label': t('settingsTitle'),
            disabled: !usable || pending,
            style: {
              ...STYLE.switchTrack,
              background: enabled ? 'var(--dsw-alias-state-business-primary)' : 'var(--dsw-alias-border-l2)',
              opacity: usable ? 1 : 0.5,
            },
            onClick: toggle,
          },
          h('span', { style: { ...STYLE.switchThumb, transform: enabled ? 'translateX(10px)' : 'none' } }),
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const runtime = createBatonClient()
        const configForms = ctx.get('configForms')

        ctx.effect(() => ctx.locale.register(NS, DICTS), 'baton: dictionaries')

        /** Stable wrappers so the slots never remount on re-registration. */
        const Row = (props) => h(CandidateRow, { ...props, runtime })
        const SettingsRow = (props) => h(GeneralRow, { ...props, runtime, configForms })

        ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, id: ENTRY_ID, order: ORDER, locale: NS }, Row))
        ctx.slots.inject(SETTINGS_SLOT, () =>
          ctx.slots.register({ name: SETTINGS_SLOT, id: SETTINGS_ID, order: SETTINGS_ORDER, locale: NS }, SettingsRow),
        )
      },
    }
  },
})
