document.addEventListener('DOMContentLoaded', () => {
  const collectBtn = document.getElementById('collectBtn')
  // const apiUrlInput = document.getElementById('apiUrl') // Removed
  const projectSelect = document.getElementById('projectSelect')
  const countrySelect = document.getElementById('countrySelect')
  const statusDiv = document.getElementById('status')
  // 国家下拉['cn', 'my', 'idn', 'th', 'ph', 'vn', 'jtw']
  const DEFAULT_COUNTRY_OPTIONS = [{
    value: 'zh',
    text: '中国'
  }, {
    value: 'my',
    text: '马来西亚'
  }, {
    value: 'idn',
    text: '印度尼西亚'
  }, {
    value: 'th',
    text: '泰国'
  }, {
    value: 'ph',
    text: '菲律宾'
  }, {
    value: 'vn',
    text: '越南'
  }, {
    value: 'jtw',
    text: '新加坡'
  }]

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

  function checkSingleOption(selectElement) {
    if (selectElement.options.length <= 1) {
      selectElement.classList.add('single-option')
    } else {
      selectElement.classList.remove('single-option')
    }
  }

  function renderCountries(list) {
    countrySelect.innerHTML = ''
    list.forEach(opt => {
      const option = document.createElement('option')
      option.value = opt.value
      option.textContent = `${opt.value.toUpperCase()} (${opt.text})`
      countrySelect.appendChild(option)
    })
    checkSingleOption(countrySelect)
  }

  async function loadCountries() {
    countrySelect.disabled = true
    countrySelect.innerHTML = '<option>加载中...</option>'

    try {
      const response = await fetch('https://demo-coreview-inner.yunlu-tech.cn/api/external/countries', {
        method: 'GET',
        credentials: 'include',
        headers: {
          'Accept': 'application/json'
        }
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
      countrySelect.disabled = false
    }
  }

  // 默认 API 地址
  const API_URL = 'https://10.99.72.87/api/coverage'

  // 将初始化包装为异步函数
  async function init() {
    let autoDetectedCountry = null

    try {
      // 尝试从页面获取 jmsCountryName
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (tab && tab.url && !tab.url.startsWith('chrome://')) {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => localStorage.getItem('jmsCountryName')
        })
        const pageCountry = results[0]?.result
        if (pageCountry) {
          const lower = pageCountry.toLowerCase()
          // 检查该值是否在我们的选项中
          const exists = countryOptions.some(opt => opt.value === lower)
          if (exists) {
            autoDetectedCountry = lower
            console.log('Auto-detected country from page:', lower)
          }
        }
      }
    } catch (err) {
      console.log('Could not detect country from page:', err)
    }

    // 加载保存的设置
    chrome.storage.local.get(['selectedProject', 'selectedCountry'], (result) => {
      if (result.selectedProject) {
        projectSelect.value = result.selectedProject
      }

      // 优先级: 页面检测 > 上次保存 > 默认
      if (autoDetectedCountry) {
        countrySelect.value = autoDetectedCountry
        // 如果检测到的和保存的不一样，更新保存并获取
        if (autoDetectedCountry !== result.selectedCountry) {
          chrome.storage.local.set({ selectedCountry: autoDetectedCountry })
        }
        fetchProjects(autoDetectedCountry)
      } else if (result.selectedCountry) {
        countrySelect.value = result.selectedCountry
        fetchProjects(result.selectedCountry)
      } else {
        // 如果没有，默认选第一个
        if (countrySelect.options.length > 0) {
          fetchProjects(countrySelect.value)
        }
      }
    })
  }

  // 执行初始化
  loadCountries().then(init)

  /* Removed input listener
  // 输入时保存设置
  apiUrlInput.addEventListener('input', () => {
    chrome.storage.local.set({ apiUrl: apiUrlInput.value })
  })
  */

  // 保存项目选择
  projectSelect.addEventListener('change', () => {
    chrome.storage.local.set({ selectedProject: projectSelect.value })
  })

  // 保存国家选择并获取项目
  countrySelect.addEventListener('change', () => {
    const country = countrySelect.value
    chrome.storage.local.set({ selectedCountry: country })
    fetchProjects(country)
  })

  function getDataKey(project, country) {
    return `__${project}__`.replace(/-/g, '_')
  }

  // 获取项目列表
  async function fetchProjects(country) {
    if (!country) return

    // 禁用并显示加载中
    projectSelect.disabled = true
    projectSelect.innerHTML = '<option>加载中...</option>'

    try {
      // 构造请求参数


      const response = await fetch(`https://demo-process-flow-inner.yunlu-tech.cn/processflow/cover/app/config/queryProjects?country=${country}&size=1000&current=1&type=vue`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Countrycode': country
        },
        body: JSON.stringify({
          country: country,
          size: 1000,
          current: 1,
          type: 'vue'
        })
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const res = await response.json()

      // 清空当前选项
      projectSelect.innerHTML = ''



      // 解析返回数据
      // 假设结构为 res.data.records 或者是 res.data
      const list = res.data?.data || res.data || []
      console.log('Fetched Projects List:', list)

      list.forEach(item => {
        const option = document.createElement('option')
        // 使用 configCode 作为 value, name 作为显示文本
        option.value = item.projectName
        option.textContent = item.projectName
        projectSelect.appendChild(option)
      })

      // 恢复上次选择的项目 (如果有)
      chrome.storage.local.get(['selectedProject'], (result) => {
        if (result.selectedProject) {
          const exists = Array.from(projectSelect.options).some(opt => opt.value === result.selectedProject)
          if (exists) {
            projectSelect.value = result.selectedProject
          }
        }
      })

    } catch (error) {
      console.error('Fetch projects failed:', error)
      projectSelect.innerHTML = '<option value="__coverage__">加载失败 - Standard (__coverage__)</option>'
      showStatus(`加载项目失败: ${error.message}`, 'error')
    } finally {
      checkSingleOption(projectSelect)
      projectSelect.disabled = false
    }
  }

  collectBtn.addEventListener('click', async () => {
    try {
      // 1. 获取当前页面 URL 以判断环境
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab) {
        throw new Error('无法获取当前标签页')
      }

      const country = countrySelect.value
      let project = projectSelect.value

      // 2. UAT 环境特殊处理
      if (project !== '__coverage__') {
        // UAT 格式: uat-front-jms{country}-{project}
        // 例如: uat-front-jmsmy-jmsmy-servicequality-web-front
        project = `uat-front-jms${country}-${project}`
      }

      // 3. 生成 Data Key
      // 如果 project 是 __coverage__，保持原样 (但上面的 if 已经排除了)
      // 否则: __uat_front_jmsmy_jmsmy_...__
      let dataKey
      if (project === '__coverage__') {
        dataKey = '__coverage__'
      } else {
        dataKey = `__${project}__`.replace(/-/g, '_')
      }

      collectBtn.disabled = true
      collectBtn.textContent = '处理中...'
      showStatus(`正在查找: ${dataKey}`)

      // 4. 执行脚本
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

      const data = results[0].result

      if (!data) {
        throw new Error(`未找到数据: ${dataKey}`)
      }

      showStatus('获取成功，正在上传...', 'success')

      // 获取项目名称 (Application Name)
      const selectedOption = projectSelect.options[projectSelect.selectedIndex]
      let applicationName = selectedOption ? selectedOption.text : ''

      // UAT 环境下 ApplicationName 也需要加前缀
      if (isUat && project !== '__coverage__') {
        applicationName = `uat-front-jms${country}-${applicationName}`
      }

      // 发送数据到 API
      // 注意: 这里传入的 project 实际上在 sendDataToApi 里没用到，因为 payload 用的 applicationName
      // 但为了保持一致性，API url 里的 country 依然是原始 country
      await sendDataToApi(API_URL, data, country, applicationName)

      showStatus(`上传成功！(${isUat ? 'UAT' : 'PROD'})`, 'success')

    } catch (error) {
      console.error(error)
      showStatus(`错误: ${error.message}`, 'error')
    } finally {
      collectBtn.disabled = false
      collectBtn.textContent = '收集并上传'
    }
  })

  async function sendDataToApi(url, coverageData, country, applicationName) {
    try {
      // 构造符合要求的 Payload
      const payload = {
        data: coverageData,
        country: country,
        applicationName: applicationName,
        appId: "",
        gitlabToken: "",
        branchDetail: null
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Countrycode': country
        },
        body: JSON.stringify(payload)
      })

      if (!response.ok) {
        const text = await response.text()
        throw new Error(`API 请求失败: ${response.status} ${text}`)
      }
    } catch (err) {
      throw err
    }
  }

  // 调试按钮逻辑
  const debugBtn = document.getElementById('debugBtn')
  if (debugBtn) {
    debugBtn.addEventListener('click', async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
        if (!tab) return

        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            return {
              url: window.location.href,
              title: document.title,
              country: localStorage.getItem('jmsCountryName'),
              project: localStorage.getItem('jmsProjectName')
            }
          }
        })

        const info = results[0]?.result
        if (info) {
          console.log('Page Info:', info)
          const msg = `URL: ${info.url}\nTitle: ${info.title}\nCountry (Storage): ${info.country || 'N/A'}\nProject (Storage): ${info.project || 'N/A'}`
          // 使用 pre 标签格式化显示或 alert，这里简单复用 statusDiv 并允许换行
          statusDiv.innerHTML = msg.replace(/\n/g, '<br/>')
          statusDiv.className = 'status-message' // 清除颜色样式，保持中性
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
