document.addEventListener('DOMContentLoaded', () => {
  const collectBtn = document.getElementById('collectBtn')
  const apiUrlInput = document.getElementById('apiUrl')
  const projectSelect = document.getElementById('projectSelect')
  const countrySelect = document.getElementById('countrySelect')
  const statusDiv = document.getElementById('status')
  // 国家下拉['cn', 'my', 'idn', 'th', 'ph', 'vn', 'jtw']
  const countryOptions = [{
    value: 'cn',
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

  // 初始化国家选项
  countryOptions.forEach(opt => {
    const option = document.createElement('option')
    option.value = opt.value
    option.textContent = `${opt.value.toUpperCase()} (${opt.text})`
    countrySelect.appendChild(option)
  })

  // 默认 API 地址
  const DEFAULT_API_URL = 'http://localhost:3000/coverage/client'

  // 加载保存的设置
  chrome.storage.local.get(['apiUrl', 'selectedProject', 'selectedCountry'], (result) => {
    apiUrlInput.value = result.apiUrl || DEFAULT_API_URL
    if (result.selectedProject) {
      projectSelect.value = result.selectedProject
    }
    if (result.selectedCountry) {
      countrySelect.value = result.selectedCountry
      // 初始化时获取项目
      fetchProjects(result.selectedCountry)
    } else {
      // 如果没有保存的国家，默认选第一个并获取
      if (countrySelect.options.length > 0) {
        fetchProjects(countrySelect.value)
      }
    }
  })

  // 输入时保存设置
  apiUrlInput.addEventListener('input', () => {
    chrome.storage.local.set({ apiUrl: apiUrlInput.value })
  })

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
    if (project === '__coverage__') {
      return '__coverage__'
    }
    // 构造 Key: __jms + country + _ + project + __
    // 例如: __jmsidn_servicequality_web_front__
    return `__jms${country}_${project}__`
  }

  // 获取项目列表
  async function fetchProjects(country) {
    if (!country) return

    // 禁用并显示加载中
    projectSelect.disabled = true
    projectSelect.innerHTML = '<option>加载中...</option>'

    try {
      // 构造请求参数


      const response = await fetch(`https://demo-process-flow-inner.yunlu-tech.cn/processflow/app/config/queryList?country=${country}&size=1000&current=1&type=vue`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Countrycode': country
        }
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const res = await response.json()

      // 清空当前选项
      projectSelect.innerHTML = ''

      // 添加默认选项
      const defaultOption = document.createElement('option')
      defaultOption.value = '__coverage__'
      defaultOption.textContent = 'Standard (__coverage__)'
      projectSelect.appendChild(defaultOption)

      // 解析返回数据
      // 假设结构为 res.data.records 或者是 res.data
      const list = res.data?.records || res.data || []

      list.forEach(item => {
        const option = document.createElement('option')
        // 使用 configCode 作为 value, name 作为显示文本
        option.value = item.configCode || item.code || item.id
        option.textContent = item.name || item.appName || 'Unknown Project'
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
      projectSelect.disabled = false
    }
  }

  collectBtn.addEventListener('click', async () => {
    const apiUrl = apiUrlInput.value.trim()
    const project = projectSelect.value
    const country = countrySelect.value
    const dataKey = getDataKey(project, country)

    if (!apiUrl) {
      showStatus('请输入有效的 API 地址', 'error')
      return
    }

    collectBtn.disabled = true
    collectBtn.textContent = '处理中...'
    showStatus(`正在查找: ${dataKey}`) // 提示用户正在查找什么Key

    try {
      // 获取当前激活的标签页
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })

      if (!tab) {
        throw new Error('无法获取当前标签页')
      }

      // 在 MAIN 世界执行脚本以访问 window 对象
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

      // 发送数据到 API
      await sendDataToApi(apiUrl, data)

      showStatus('上传成功！', 'success')

    } catch (error) {
      console.error(error)
      showStatus(`错误: ${error.message}`, 'error')
    } finally {
      collectBtn.disabled = false
      collectBtn.textContent = '收集并上传'
    }
  })

  async function sendDataToApi(url, data) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(data)
      })

      if (!response.ok) {
        const text = await response.text()
        throw new Error(`API 请求失败: ${response.status} ${text}`)
      }
    } catch (err) {
      throw err
    }
  }

  function showStatus(message, type = '') {
    statusDiv.textContent = message
    statusDiv.className = 'status-message ' + type
  }
})
