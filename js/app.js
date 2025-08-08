;(function () {
	const el = (id) => document.getElementById(id)
	const dropZone = el('dropZone')
	const fileInput = el('fileInput')
	const browseBtn = el('browseBtn')
	const runBtn = el('runBtn')
	const reprocessBtn = el('reprocessBtn')
	const clearBtn = el('clearBtn')
	const cancelBtn = el('cancelBtn')
	const rotateBtn = el('rotateBtn')
	const copyBtn = el('copyBtn')
	const downloadBtn = el('downloadBtn')
	const preview = el('preview')
	const zoomWrap = el('zoomWrap')
	const zoomRange = el('zoomRange')
	const zoomLabel = el('zoomLabel')
	const output = el('output')
	const statusBadge = el('statusBadge')
	const progressBar = el('progressBar')
	const progressLabel = el('progressLabel')
	const progressText = el('progressText')
	const confidenceText = el('confidenceText')
	const langSelect = el('langSelect')
	const langFilter = el('langFilter')
	const langSelectAll = el('langSelectAll')
	const langClear = el('langClear')
	const historyEl = el('history')
	const histEmpty = el('histEmpty')
	const themeBtn = el('themeBtn')

	let currentImage = null
	let currentImageURL = null
	let rotatedCanvas = null
	let worker = null // reserved for potential reuse
	let cancelRequested = false
	let history = []
	let lastResult = null
	let currentRotation = 0

	// Theme toggle
	themeBtn.addEventListener('click', () => {
		const root = document.documentElement
		const dark = root.getAttribute('data-theme') === 'dark'
		root.setAttribute('data-theme', dark ? 'light' : 'dark')
		themeBtn.innerHTML = dark ? '☀️ <span>Light</span>' : '🌙 <span>Dark</span>'
	})

	function setStatus(text, type = 'info') {
		statusBadge.textContent = 'STATUS: ' + text.toUpperCase()
		statusBadge.style.background =
			type === 'error' ? 'var(--danger)' : 'rgba(255,255,255,.08)'
		statusBadge.style.color = type === 'error' ? '#fff' : 'var(--text-dim)'
	}
	function resetUI() {
		progressBar.classList.add('hidden')
		progressLabel.hidden = true
		progressBar.querySelector('span').style.width = '0%'
		progressText.textContent = 'Idle'
		confidenceText.textContent = ''
		runBtn.disabled = !currentImage
		reprocessBtn.disabled = !lastResult
		clearBtn.disabled = !currentImage
		cancelBtn.disabled = true
		rotateBtn.disabled = !currentImage
	}
	function humanFileSize(bytes) {
		if (!bytes) return '0 B'
		const k = 1024,
			sizes = ['B', 'KB', 'MB', 'GB']
		const i = Math.floor(Math.log(bytes) / Math.log(k))
		return (bytes / Math.pow(k, i)).toFixed(i ? 1 : 0) + ' ' + sizes[i]
	}
	function loadImage(file) {
		if (currentImageURL) URL.revokeObjectURL(currentImageURL)
		currentImage = file
		currentRotation = 0
		const url = URL.createObjectURL(file)
		currentImageURL = url
		preview.innerHTML = ''
		const img = document.createElement('img')
		img.alt = 'Selected image'
		img.draggable = false
		img.addEventListener('load', () => {
			URL.revokeObjectURL(url)
			zoomWrap.classList.remove('hidden')
		})
		img.src = url
		preview.appendChild(img)
		setStatus('Image loaded (' + humanFileSize(file.size) + ')')
		runBtn.disabled = false
		clearBtn.disabled = false
		rotateBtn.disabled = false
		output.textContent = ''
		lastResult = null
		reprocessBtn.disabled = true
		copyBtn.disabled = true
		downloadBtn.disabled = true
	}
	function handleFiles(files) {
		if (!files || !files.length) return
		const f = files[0]
		if (!f.type.startsWith('image/')) {
			setStatus('Not an image', 'error')
			return
		}
		loadImage(f)
	}
	browseBtn.addEventListener('click', () => fileInput.click())
	fileInput.addEventListener('change', (e) => handleFiles(e.target.files))
	dropZone.addEventListener('dragover', (e) => {
		e.preventDefault()
		dropZone.classList.add('dragover')
	})
	dropZone.addEventListener('dragleave', () =>
		dropZone.classList.remove('dragover')
	)
	dropZone.addEventListener('drop', (e) => {
		e.preventDefault()
		dropZone.classList.remove('dragover')
		handleFiles(e.dataTransfer.files)
	})
	dropZone.addEventListener('keydown', (e) => {
		if (e.key === 'Enter' || e.key === ' ') fileInput.click()
	})

	zoomRange.addEventListener('input', () => {
		const img = preview.querySelector('img')
		if (!img) return
		const val = zoomRange.value
		img.style.transform = `scale(${val / 100})`
		zoomLabel.textContent = val + '%'
	})

	rotateBtn.addEventListener('click', () => {
		const img = preview.querySelector('img')
		if (!img) return
		currentRotation = (currentRotation + 90) % 360
		img.style.transform = `scale(${
			zoomRange.value / 100
		}) rotate(${currentRotation}deg)`
		setStatus('Rotated ' + currentRotation + '°')
	})

	clearBtn.addEventListener('click', () => {
		currentImage = null
		rotatedCanvas = null
		preview.innerHTML =
			'<div class="placeholder">Drag & Drop image<br/>or<br/><button class="select-btn" id="browseBtn2" type="button">📁 Choose Image</button></div>'
		document
			.getElementById('browseBtn2')
			.addEventListener('click', () => fileInput.click())
		zoomWrap.classList.add('hidden')
		output.textContent = ''
		lastResult = null
		copyBtn.disabled = true
		downloadBtn.disabled = true
		runBtn.disabled = true
		reprocessBtn.disabled = true
		rotateBtn.disabled = true
		setStatus('Cleared')
		resetUI()
	})

	function canvasFromImage(img) {
		const c = document.createElement('canvas')
		const maxDim = 2500
		let { naturalWidth: w, naturalHeight: h } = img
		let angle = currentRotation % 360
		let cw = angle === 90 || angle === 270 ? h : w
		let ch = angle === 90 || angle === 270 ? w : h
		const scale = Math.min(1, maxDim / Math.max(cw, ch))
		cw = Math.round(cw * scale)
		ch = Math.round(ch * scale)
		c.width = cw
		c.height = ch
		const ctx = c.getContext('2d')
		ctx.save()
		if (angle) {
			ctx.translate(cw / 2, ch / 2)
			ctx.rotate((angle * Math.PI) / 180)
			if (angle === 90 || angle === 270) {
				ctx.drawImage(
					img,
					(-h / 2) * scale,
					(-w / 2) * scale,
					h * scale,
					w * scale
				)
			} else {
				ctx.drawImage(
					img,
					(-w / 2) * scale,
					(-h / 2) * scale,
					w * scale,
					h * scale
				)
			}
		} else {
			ctx.drawImage(img, 0, 0, cw, ch)
		}
		ctx.restore()
		return c
	}

	async function runOCR(reuseLastImage = false) {
		if (!currentImage) return
		cancelRequested = false
		const imgEl = preview.querySelector('img')
		if (!imgEl) {
			setStatus('No image', 'error')
			return
		}
		setStatus('Processing…')
		runBtn.disabled = true
		cancelBtn.disabled = true
		reprocessBtn.disabled = true
		copyBtn.disabled = true
		downloadBtn.disabled = true
		rotateBtn.disabled = true
		progressBar.classList.remove('hidden')
		progressLabel.hidden = false
		progressText.textContent = 'Initializing'
		rotatedCanvas = canvasFromImage(imgEl)
		const dataURL = rotatedCanvas.toDataURL('image/png')
		try {
			const selected = Array.from(langSelect.selectedOptions).map(
				(o) => o.value
			)
			const lang = selected.length ? selected.join('+') : 'eng'
			const t0 = performance.now()
			const {
				data: { text, confidence },
			} = await Tesseract.recognize(dataURL, lang, {
				logger: (m) => {
					if (cancelRequested) return
					if (m.status === 'recognizing text') {
						progressText.textContent = m.status + '…'
						const prog = (m.progress || 0) * 100
						progressBar.querySelector('span').style.width =
							prog.toFixed(2) + '%'
					} else if (m.status) {
						progressText.textContent = m.status.replace(/_/g, ' ') + '…'
					}
				},
			})
			const dt = (performance.now() - t0) / 1000
			output.textContent = text.trim()
			lastResult = { text: text.trim(), confidence, lang, time: dt }
			confidenceText.textContent = 'Confidence: ' + confidence.toFixed(1) + '%'
			setStatus(
				'Done (' + confidence.toFixed(0) + '% conf / ' + dt.toFixed(2) + 's)'
			)
			addToHistory(lastResult, dataURL)
			copyBtn.disabled = !text.trim()
			downloadBtn.disabled = !text.trim()
			reprocessBtn.disabled = false
		} catch (err) {
			if (cancelRequested) {
				setStatus('Cancelled', 'error')
			} else {
				console.error(err)
				setStatus('Error', 'error')
				output.textContent = 'Error: ' + err.message
			}
		} finally {
			resetUI()
		}
	}

	function addToHistory(res, thumb) {
		histEmpty && histEmpty.remove()
		history.unshift({ ...res, thumb })
		renderHistory()
	}
	function renderHistory() {
		historyEl.querySelectorAll('.hist-item').forEach((n) => n.remove())
		history.forEach((h, i) => {
			const div = document.createElement('div')
			div.className = 'hist-item'
			div.innerHTML = `\n          <img src="${h.thumb}" alt="history thumb ${
				i + 1
			}" loading="lazy"/>\n          <div>\n            <small>${new Date().toLocaleTimeString()} • ${
				h.lang
			} • ${h.confidence.toFixed(0)}% • ${h.time.toFixed(
				2
			)}s</small>\n            <pre>${escapeHTML(h.text.slice(0, 400))}${
				h.text.length > 400 ? '…' : ''
			}</pre>\n          </div>\n          <div class="hist-actions">\n            <button class="btn outline" data-act="copy" data-idx="${i}" title="Copy text">📋</button>\n            <button class="btn outline" data-act="load" data-idx="${i}" title="Load into output">⬇</button>\n          </div>`
			historyEl.appendChild(div)
		})
	}
	historyEl.addEventListener('click', (e) => {
		const t = e.target.closest('button')
		if (!t) return
		const idx = +t.dataset.idx
		const item = history[idx]
		if (!item) return
		if (t.dataset.act === 'copy') {
			navigator.clipboard
				.writeText(item.text)
				.then(() => setStatus('Copied history item'))
		}
		if (t.dataset.act === 'load') {
			output.textContent = item.text
			copyBtn.disabled = false
			downloadBtn.disabled = false
			lastResult = item
			setStatus('Loaded from history')
		}
	})

	function escapeHTML(str) {
		return str.replace(
			/[&<>"']/g,
			(c) =>
				({
					'&': '&amp;',
					'<': '&lt;',
					'>': '&gt;',
					'"': '&quot;',
					"'": '&#39;',
				}[c])
		)
	}

	runBtn.addEventListener('click', () => runOCR())
	reprocessBtn.addEventListener('click', () => runOCR(true))
	cancelBtn.addEventListener('click', () => {
		cancelRequested = true
		setStatus('Cancelling…')
		cancelBtn.disabled = true
	})
	copyBtn.addEventListener('click', () => {
		if (!output.textContent) return
		navigator.clipboard
			.writeText(output.textContent)
			.then(() => setStatus('Copied to clipboard'))
	})
	downloadBtn.addEventListener('click', () => {
		if (!output.textContent) return
		const blob = new Blob([output.textContent], { type: 'text/plain' })
		const a = document.createElement('a')
		a.href = URL.createObjectURL(blob)
		a.download = 'ocr-' + Date.now() + '.txt'
		document.body.appendChild(a)
		a.click()
		setTimeout(() => {
			URL.revokeObjectURL(a.href)
			a.remove()
		}, 0)
		setStatus('Saved .txt')
	})

	window.addEventListener('keydown', (e) => {
		if (e.ctrlKey && e.key === 'Enter' && !runBtn.disabled) runBtn.click()
		if (e.key === 'Escape' && !cancelBtn.disabled) cancelBtn.click()
	})

	// Languages
	const ALL_LANGS = [
		['eng', 'English'],
		['spa', 'Spanish'],
		['fra', 'French'],
		['deu', 'German'],
		['ita', 'Italian'],
		['por', 'Portuguese'],
		['nld', 'Dutch'],
		['dan', 'Danish'],
		['nor', 'Norwegian'],
		['swe', 'Swedish'],
		['fin', 'Finnish'],
		['est', 'Estonian'],
		['lav', 'Latvian'],
		['lit', 'Lithuanian'],
		['pol', 'Polish'],
		['ces', 'Czech'],
		['slk', 'Slovak'],
		['slv', 'Slovenian'],
		['hun', 'Hungarian'],
		['ron', 'Romanian'],
		['cat', 'Catalan'],
		['gle', 'Irish'],
		['eus', 'Basque'],
		['glg', 'Galician'],
		['isl', 'Icelandic'],
		['hrv', 'Croatian'],
		['bos', 'Bosnian'],
		['srp', 'Serbian (Latin)'],
		['srp_latn', 'Serbian Latin (alias)'],
		['tur', 'Turkish'],
		['aze', 'Azerbaijani'],
		['alb', 'Albanian'],
		['ltz', 'Luxembourgish'],
		['afr', 'Afrikaans'],
		['tlh', 'Klingon (fun)'],
		['rus', 'Russian'],
		['ukr', 'Ukrainian'],
		['bel', 'Belarusian'],
		['bul', 'Bulgarian'],
		['mkd', 'Macedonian'],
		['srp_cyrillic', 'Serbian (Cyrillic)'],
		['kaz', 'Kazakh'],
		['kir', 'Kyrgyz'],
		['uzb', 'Uzbek'],
		['uzb_cyrillic', 'Uzbek (Cyrillic)'],
		['tat', 'Tatar'],
		['tur_latn', 'Turkish Latin (alias)'],
		['ell', 'Greek'],
		['grc', 'Ancient Greek'],
		['chi_sim', 'Chinese Simplified'],
		['chi_tra', 'Chinese Traditional'],
		['jpn', 'Japanese'],
		['kor', 'Korean'],
		['hin', 'Hindi'],
		['ben', 'Bengali'],
		['tam', 'Tamil'],
		['tel', 'Telugu'],
		['kan', 'Kannada'],
		['mal', 'Malayalam'],
		['pan', 'Punjabi'],
		['guj', 'Gujarati'],
		['mar', 'Marathi'],
		['san', 'Sanskrit'],
		['nep', 'Nepali'],
		['ori', 'Odia'],
		['sin', 'Sinhala'],
		['tha', 'Thai'],
		['lao', 'Lao'],
		['khm', 'Khmer'],
		['bur', 'Burmese'],
		['vie', 'Vietnamese'],
		['ind', 'Indonesian'],
		['msa', 'Malay'],
		['tgl', 'Tagalog'],
		['malay', 'Malay (alias)'],
		['ara', 'Arabic'],
		['heb', 'Hebrew'],
		['amh', 'Amharic'],
		['aze_cyrl', 'Azerbaijani Cyrillic'],
		['syr', 'Syriac'],
		['fas', 'Persian'],
		['pus', 'Pashto'],
		['urd', 'Urdu'],
		['swa', 'Swahili'],
		['som', 'Somali'],
		['yor', 'Yoruba'],
		['hau', 'Hausa'],
		['zul', 'Zulu'],
		['osd', 'Orientation & Script Detection'],
		['equ', 'Math / Equation'],
		['frk', 'Fraktur'],
		['enm', 'Middle English'],
		['lat', 'Latin'],
		['chi_sim_vert', 'Chinese Simplified Vertical'],
		['chi_tra_vert', 'Chinese Traditional Vertical'],
	]
	function populateLangs() {
		langSelect.innerHTML = ''
		ALL_LANGS.forEach(([code, name]) => {
			const opt = document.createElement('option')
			opt.value = code
			opt.textContent = name + ' (' + code + ')'
			if (code === 'eng') opt.selected = true
			langSelect.appendChild(opt)
		})
	}
	populateLangs()
	langFilter.addEventListener('input', () => {
		const q = langFilter.value.trim().toLowerCase()
		Array.from(langSelect.options).forEach((o) => {
			const txt = o.textContent.toLowerCase()
			o.hidden = q && !txt.includes(q)
		})
	})
	langSelectAll.addEventListener('click', () => {
		Array.from(langSelect.options).forEach((o) => {
			if (!o.hidden) o.selected = true
		})
	})
	langClear.addEventListener('click', () => {
		Array.from(langSelect.options).forEach((o) => {
			o.selected = false
		})
		const eng = Array.from(langSelect.options).find((o) => o.value === 'eng')
		if (eng) eng.selected = true
	})
	resetUI()
})()
