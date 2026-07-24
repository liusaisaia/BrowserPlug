document.addEventListener('DOMContentLoaded', () => {
  const collectBtn = document.getElementById('collectBtn')
  const statusDiv = document.getElementById('status')
  const debugBtn = document.getElementById('debugBtn')

  const CONFIG = {
    API: {
      // 提交到新覆盖率服务（走内网域名+网关，host_permissions 已含该域名）
      COVERAGE: 'https://demo-coreview-inner.yunlu-tech.cn/api/coverage/submit',
      // 任务生命周期接口（同一服务，submit 前需确保有 running 任务）
      HAS_RUNNING_TASK: 'https://demo-coreview-inner.yunlu-tech.cn/api/coverage/hasRunningTask',
      CREATE_TASK: 'https://demo-coreview-inner.yunlu-tech.cn/api/coverage/createTask',
      COUNTRIES: 'https://demo-coreview-inner.yunlu-tech.cn/api/external/countries',
      PROJECTS: 'https://demo-process-flow-inner.yunlu-tech.cn/processflow/cover/app/config/queryProjects'
    }
  }

  const DEFAULT_COUNTRY_OPTIONS = [
    { value: 'zh', text: '中国' },
    { value: 'my', text: '马来西亚' },
    { value: 'idn', text: '印度尼西亚' },
    { value: 'th', text: '泰国' },
    { value: 'ph', text: '菲律宾' },
    { value: 'vn', text: '越南' },
    { value: 'jtw', text: '新加坡' }
  ]

  /**
   * 自定义下拉组件：菜单走文档流展开（非浮层），展开时推开下方内容，避免遮挡。
   * 提供 setOptions / setValue / getValue / getSelectedText / hasOption /
   * setDisabled / setLoading / setErrorOption / onChange 等方法。
   * setValue 不触发 change（匹配原生 select.value 赋值行为）。
   */
  function createSelect(root) {
    const trigger = root.querySelector('.jt-select__trigger')
    const valueEl = root.querySelector('.jt-select__value')
    const menu = root.querySelector('.jt-select__menu')

    let options = []
    let selectedValue = ''
    let disabled = false
    const changeListeners = []

    const findOption = (v) => options.find((o) => o.value === v)

    function renderMenu() {
      menu.innerHTML = ''
      options.forEach((opt) => {
        const item = document.createElement('div')
        item.className = 'jt-select__option'
        if (opt.value === selectedValue) item.classList.add('is-selected')
        item.dataset.value = opt.value
        item.textContent = opt.label
        item.addEventListener('click', () => {
          if (disabled || !findOption(opt.value)) return
          selectedValue = opt.value
          updateSelected()
          renderValue()
          changeListeners.forEach((cb) => cb(selectedValue))
          close()
        })
        menu.appendChild(item)
      })
    }

    function renderValue() {
      const opt = findOption(selectedValue)
      if (opt) {
        valueEl.textContent = opt.label
      } else if (options[0]) {
        valueEl.textContent = options[0].label
      }
    }

    // 只切换选中态，不重建 DOM，避免菜单高度抖动
    function updateSelected() {
      menu.querySelectorAll('.jt-select__option').forEach((el) => {
        el.classList.toggle('is-selected', el.dataset.value === selectedValue)
      })
    }

    function syncSingle() {
      root.classList.toggle('single-option', options.length <= 1)
    }

    function setOptions(list) {
      options = list.map((o) => ({ value: String(o.value), label: String(o.label) }))
      if (!findOption(selectedValue)) {
        selectedValue = options[0] ? options[0].value : ''
      }
      renderMenu()
      renderValue()
      syncSingle()
    }

    function setValue(v) {
      // 不在选项中则不改变（匹配原生 select.value 设不上的行为），且不触发 change
      if (!findOption(v)) return
      selectedValue = v
      updateSelected()
      renderValue()
    }

    const getValue = () => selectedValue
    const getSelectedText = () => {
      const opt = findOption(selectedValue)
      return opt ? opt.label : ''
    }
    const hasOption = (v) => !!findOption(v)

    function setDisabled(d) {
      disabled = d
      root.classList.toggle('is-disabled', d)
      if (d) close()
    }

    function setLoading(text) {
      options = []
      selectedValue = ''
      valueEl.textContent = text
      menu.innerHTML = ''
      syncSingle()
    }

    function setErrorOption(text) {
      setOptions([{ value: '__coverage__', label: text }])
    }

    function onChange(cb) {
      changeListeners.push(cb)
    }

    function open() {
      if (disabled || !options.length) return
      root.classList.add('is-open')
    }
    function close() {
      root.classList.remove('is-open')
    }

    trigger.addEventListener('click', () => {
      if (disabled) return
      if (root.classList.contains('is-open')) {
        close()
      } else {
        open()
      }
    })
    document.addEventListener('click', (e) => {
      if (!root.contains(e.target)) close()
    })

    return {
      setOptions, setValue, getValue, getSelectedText, hasOption,
      setDisabled, setLoading, setErrorOption, onChange, open, close,
      get count() { return options.length }
    }
  }

  const countrySelect = createSelect(document.getElementById('countrySelect'))
  const projectSelect = createSelect(document.getElementById('projectSelect'))

  // projectSelect 初始默认项（与原 <option value="__coverage__"> 一致）
  projectSelect.setOptions([{ value: '__coverage__', label: 'Standard (__coverage__)' }])

  let countryOptions = []

  function normalizeCountries(res) {
    const raw =
      res?.data?.data ??
      res?.data?.records ??
      res?.data ??
      res?.records ??
      res ??
      []

    const list = Array.isArray(raw) ? raw : []

    const normalized = list
      .map((item) => {
        const code =
          item?.code ??
          item?.countryCode ??
          item?.country ??
          item?.value ??
          item?.key ??
          item?.abbr

        const name =
          item?.name ??
          item?.countryName ??
          item?.text ??
          item?.label ??
          item?.title

        if (!code) return null

        return {
          value: String(code).toLowerCase(),
          text: String(name ?? code)
        }
      })
      .filter(Boolean)

    const seen = new Set()
    return normalized.filter((item) => {
      if (seen.has(item.value)) return false
      seen.add(item.value)
      return true
    })
  }

  function renderCountries(list) {
    countrySelect.setOptions(list.map((opt) => ({
      value: opt.value,
      label: `${opt.value.toUpperCase()} (${opt.text})`
    })))
  }

  async function loadCountries() {
    countrySelect.setDisabled(true)
    countrySelect.setLoading('加载中...')

    try {
      const response = await fetch(CONFIG.API.COUNTRIES, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' }
      })
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const contentType = response.headers.get('content-type') || ''
      let res
      if (contentType.includes('application/json')) {
        res = await response.json()
      } else {
        const text = await response.text()
        const snippet = text.slice(0, 160).replace(/\s+/g, ' ')
        throw new Error(`响应不是 JSON (${contentType || 'unknown'}): ${snippet}`)
      }
      const list = normalizeCountries(res)
      if (!list.length) {
        throw new Error('empty countries')
      }

      countryOptions = list
    } catch (error) {
      console.error('Fetch countries failed:', error)
      countryOptions = DEFAULT_COUNTRY_OPTIONS
      showStatus(`加载国家失败: ${error.message}`, 'error')
    } finally {
      renderCountries(countryOptions)
      countrySelect.setDisabled(false)
    }
  }

  async function init() {
    let autoDetectedCountry = null

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (tab?.url && !tab.url.startsWith('chrome://')) {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => localStorage.getItem('jmsCountryName')
        })
        const pageCountry = results[0]?.result
        if (pageCountry) {
          const lower = pageCountry.toLowerCase()
          const exists = countryOptions.some((opt) => opt.value === lower)
          if (exists) {
            autoDetectedCountry = lower
            console.log('Auto-detected country from page:', lower)
          }
        }
      }
    } catch (err) {
      console.log('Could not detect country from page:', err)
    }

    const result = await chrome.storage.local.get(['selectedProject', 'selectedCountry'])

    if (result.selectedProject) {
      projectSelect.setValue(result.selectedProject)
    }

    if (autoDetectedCountry) {
      countrySelect.setValue(autoDetectedCountry)
      if (autoDetectedCountry !== result.selectedCountry) {
        await chrome.storage.local.set({ selectedCountry: autoDetectedCountry })
      }
      fetchProjects(autoDetectedCountry)
    } else if (result.selectedCountry) {
      countrySelect.setValue(result.selectedCountry)
      fetchProjects(result.selectedCountry)
    } else if (countrySelect.count > 0) {
      fetchProjects(countrySelect.getValue())
    }
  }

  loadCountries().then(init)

  projectSelect.onChange((value) => {
    chrome.storage.local.set({ selectedProject: value })
  })

  countrySelect.onChange((country) => {
    chrome.storage.local.set({ selectedCountry: country })
    fetchProjects(country)
  })

  async function fetchProjects(country) {
    if (!country) return

    projectSelect.setDisabled(true)
    projectSelect.setLoading('加载中...')

    try {
      const url = `${CONFIG.API.PROJECTS}?country=${country}&size=1000&current=1&type=vue`
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Countrycode: country
        },
        body: JSON.stringify({
          country,
          size: 1000,
          current: 1,
          type: 'vue'
        })
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const res = await response.json()
      const list = res.data?.data || res.data || []
      console.log('Fetched Projects List:', list)

      projectSelect.setOptions(
        list.map((item) => ({ value: item.projectName, label: item.projectName }))
      )

      const result = await chrome.storage.local.get(['selectedProject'])
      if (result.selectedProject && projectSelect.hasOption(result.selectedProject)) {
        projectSelect.setValue(result.selectedProject)
      }
    } catch (error) {
      console.error('Fetch projects failed:', error)
      projectSelect.setErrorOption('加载失败 - Standard (__coverage__)')
      showStatus(`加载项目失败: ${error.message}`, 'error')
    } finally {
      projectSelect.setDisabled(false)
    }
  }

  /**
   * 提交前确保当前 country+applicationName 有 running 任务。
   * 后端契约：submit 必须在 running 任务存在时才接受，否则返回 401。
   * 流程：hasRunningTask -> 无任务则 createTask -> 返回 taskId（仅 createTask 返回）
   */
  async function ensureRunningTask(country, applicationName) {
    const query = `?country=${encodeURIComponent(country)}&applicationName=${encodeURIComponent(applicationName)}`

    const hasRes = await fetch(`${CONFIG.API.HAS_RUNNING_TASK}${query}`, {
      method: 'GET',
      headers: { Countrycode: country, Accept: 'application/json' }
    })
    if (!hasRes.ok) {
      throw new Error(`查询任务失败: ${hasRes.status}`)
    }
    const hasJson = await hasRes.json()
    if (hasJson?.code === 1 && hasJson?.data === true) {
      return null // 已有 running 任务，无需新建
    }

    // 无 running 任务，创建
    const createRes = await fetch(`${CONFIG.API.CREATE_TASK}${query}`, {
      method: 'GET',
      headers: { Countrycode: country, Accept: 'application/json' }
    })
    if (!createRes.ok) {
      throw new Error(`创建任务失败: ${createRes.status}`)
    }
    const createJson = await createRes.json()
    if (createJson?.code !== 1) {
      throw new Error(`创建任务失败: ${createJson?.msg || '未知错误'}`)
    }
    return createJson?.data?.taskId ?? null
  }

  collectBtn.addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab) {
        throw new Error('无法获取当前标签页')
      }

      const country = countrySelect.getValue()
      let project = projectSelect.getValue()

      if (project !== '__coverage__') {
        project = `uat-front-jms${country}-${project}`
      }

      const dataKey = project === '__coverage__'
        ? '__coverage__'
        : `__${project}__`.replace(/-/g, '_')

      collectBtn.disabled = true
      collectBtn.textContent = '处理中...'
      showStatus(`正在查找: ${dataKey}`)

      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        args: [dataKey],
        func: (key) => {
          if (typeof window[key] === 'undefined') {
            return null
          }
          return window[key]
        }
      })

      const data = results[0]?.result
      if (!data) {
        throw new Error(`未找到数据: ${dataKey}`)
      }

      showStatus('获取成功，正在上传...', 'success')

      let applicationName = projectSelect.getSelectedText()

      if (project !== '__coverage__') {
        applicationName = `uat-front-jms${country}-${applicationName}`
      }

      // 提交前确保有 running 任务，否则后端会以「没有正在执行的任务」拒绝
      showStatus('正在确认/创建覆盖率任务...', 'success')
      await ensureRunningTask(country, applicationName)

      await sendDataToApi(CONFIG.API.COVERAGE, data, country, applicationName)
      showStatus('上传成功！', 'success')

    } catch (error) {
      console.error(error)
      showStatus(`错误: ${error.message}`, 'error')
    } finally {
      collectBtn.disabled = false
      collectBtn.textContent = '收集并上传'
    }
  })

  async function sendDataToApi(url, coverageData, country, applicationName) {
    const payload = {
      data: coverageData,
      country,
      applicationName,
      appId: '',
      gitlabToken: '',
      branchDetail: null
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Countrycode: country
      },
      body: JSON.stringify(payload)
    })

    if (!response.ok) {
      const text = await response.text()
      throw new Error(`API 请求失败: ${response.status} ${text}`)
    }
  }

  if (debugBtn) {
    debugBtn.addEventListener('click', async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
        if (!tab) return

        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => ({
            url: window.location.href,
            title: document.title,
            country: localStorage.getItem('jmsCountryName'),
            project: localStorage.getItem('jmsProjectName')
          })
        })

        const info = results[0]?.result
        if (info) {
          console.log('Page Info:', info)
          const msg = `URL: ${info.url}\nTitle: ${info.title}\nCountry (Storage): ${info.country || 'N/A'}\nProject (Storage): ${info.project || 'N/A'}`
          statusDiv.innerHTML = msg.replace(/\n/g, '<br/>')
          statusDiv.className = 'status-message'
        }
      } catch (err) {
        console.error('Debug info fetch failed:', err)
        showStatus(`调试获取失败: ${err.message}`, 'error')
      }
    })
  }

  function showStatus(message, type = '') {
    statusDiv.textContent = message
    statusDiv.className = 'status-message ' + type
  }
})
