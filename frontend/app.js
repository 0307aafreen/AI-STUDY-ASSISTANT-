const API_URL = "http://127.0.0.1:8000/api";
const isDashboardPage = window.location.pathname.includes("dashboard.html");

if (!isDashboardPage) {
    const authForm = document.getElementById("auth-form");
    const emailInput = document.getElementById("email");
    const passwordInput = document.getElementById("password");
    const authTitle = document.getElementById("auth-title");
    const authSubtitle = document.getElementById("auth-subtitle");
    const authSubmitBtn = document.getElementById("auth-submit-btn");
    const toggleLink = document.getElementById("toggle-link");
    const toggleText = document.getElementById("toggle-text");
    const errorMessage = document.getElementById("error-message");

    let isLoginMode = true;

    toggleLink.addEventListener("click", () => {
        isLoginMode = !isLoginMode;
        errorMessage.classList.add("hidden");
        if (isLoginMode) {
            authTitle.textContent = "Welcome Back";
            authSubtitle.textContent = "Log in to access your AI study materials";
            authSubmitBtn.textContent = "Sign In";
            toggleText.innerHTML = `Don't have an account? <span id="toggle-link">Register here</span>`;
        } else {
            authTitle.textContent = "Create Account";
            authSubtitle.textContent = "Sign up to start extracting study materials";
            authSubmitBtn.textContent = "Register";
            toggleText.innerHTML = `Already have an account? <span id="toggle-link">Sign in here</span>`;
        }
        document.getElementById("toggle-link").addEventListener("click", arguments.callee);
    });

    authForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const endpoint = isLoginMode ? "/auth/login" : "/auth/register";
        try {
            const response = await fetch(`${API_URL}${endpoint}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: emailInput.value.trim(), password: passwordInput.value })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.detail || "Authentication failure.");

            if (isLoginMode) {
                localStorage.setItem("study_token", data.access_token);
                window.location.href = "dashboard.html";
            } else {
                alert("Registration successful! You can now sign in.");
                toggleLink.click();
                passwordInput.value = "";
            }
        } catch (err) {
            errorMessage.textContent = err.message;
            errorMessage.classList.remove("hidden");
        }
    });

} else {
    const token = localStorage.getItem("study_token");
    if (!token) { window.location.href = "index.html"; }

    const documentList = document.getElementById("document-list");
    const uploadForm = document.getElementById("upload-form");
    const fileInput = document.getElementById("file-input");
    const uploadError = document.getElementById("upload-error");
    const workspace = document.getElementById("study-workspace");
    const logoutBtn = document.getElementById("logout-btn");
    const tabFlashcards = document.getElementById("tab-flashcards");
    const tabQuiz = document.getElementById("tab-quiz");

    let activeDocumentId = null;
    let activeTab = "flashcards";
    let currentFlashcards = [];
    let currentQuizQuestions = [];
    let currentCardIndex = 0;

    logoutBtn.addEventListener("click", () => {
        localStorage.removeItem("study_token");
        window.location.href = "index.html";
    });

    tabFlashcards.addEventListener("click", () => { switchTab("flashcards"); });
    tabQuiz.addEventListener("click", () => { switchTab("quiz"); });

    function switchTab(target) {
        if (!activeDocumentId || activeTab === target) return;
        activeTab = target;
        tabFlashcards.classList.toggle("active", target === "flashcards");
        tabQuiz.classList.toggle("active", target === "quiz");
        renderStudyContent();
    }

    async function loadDocuments() {
        try {
            const res = await fetch(`${API_URL}/documents`, {
                headers: { "Authorization": `Bearer ${token}` }
            });
            const docs = await res.json();
            if (!res.ok) throw new Error();

            if (docs.length === 0) {
                documentList.innerHTML = `<p class="empty-notice">No documents uploaded yet.</p>`;
                return;
            }

            documentList.innerHTML = docs.map(d => `
                <div class="doc-item ${activeDocumentId === d.id ? 'selected' : ''}" data-id="${d.id}" id="doc-item-${d.id}">
                    <div class="doc-info">
                        <h4>${d.filename}</h4>
                        <span>Uploaded: ${new Date(d.upload_timestamp).toLocaleDateString()}</span>
                    </div>
                    <div class="doc-actions">
                        <button class="gen-btn" onclick="event.stopPropagation(); triggerGeneration(event, ${d.id})">Generate AI Tools</button>
                        <button class="del-btn" onclick="event.stopPropagation(); deleteDoc(${d.id})">Delete</button>
                    </div>
                </div>
            `).join('');

            document.querySelectorAll(".doc-item").forEach(item => {
                item.addEventListener("click", () => {
                    selectDocumentElement(parseInt(item.getAttribute("data-id")));
                });
            });
        } catch (err) {
            documentList.innerHTML = `<p class="empty-notice" style="color:var(--error-red)">Error loading documents.</p>`;
        }
    }

    function selectDocumentElement(id) {
        activeDocumentId = id;
        document.querySelectorAll(".doc-item").forEach(i => i.classList.remove("selected"));
        const matchingItem = document.getElementById(`doc-item-${id}`);
        if (matchingItem) matchingItem.classList.add("selected");
        fetchDocumentMaterials();
    }

    uploadForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        uploadError.classList.add("hidden");
        const formData = new FormData();
        formData.append("file", fileInput.files[0]);

        try {
            const res = await fetch(`${API_URL}/documents/upload`, {
                method: "POST",
                headers: { "Authorization": `Bearer ${token}` },
                body: formData
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Upload failure.");
            
            uploadForm.reset();
            loadDocuments();
        } catch (err) {
            uploadError.textContent = err.message;
            uploadError.classList.remove("hidden");
        }
    });

    window.deleteDoc = async (id) => {
        if (!confirm("Are you sure? This deletes all associated materials!")) return;
        try {
            const res = await fetch(`${API_URL}/documents/${id}`, {
                method: "DELETE",
                headers: { "Authorization": `Bearer ${token}` }
            });
            if (res.ok) {
                if (activeDocumentId === id) { activeDocumentId = null; resetWorkspace(); }
                loadDocuments();
            }
        } catch (err) { alert("Deletion failure."); }
    };

    window.triggerGeneration = async (e, id) => {
        const btn = e.target;
        btn.textContent = "AI Processing (30s)...";
        btn.disabled = true;

        // Force item row selection highlights instantly
        selectDocumentElement(id);

        try {
            const res = await fetch(`${API_URL}/documents/${id}/generate`, {
                method: "POST",
                headers: { "Authorization": `Bearer ${token}` }
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "AI Content creation failed.");
            
            alert(data.detail);
            fetchDocumentMaterials(); // Auto-refresh layout content
        } catch (err) {
            alert(err.message);
        } finally {
            if (btn) {
                btn.textContent = "Generate AI Tools";
                btn.disabled = false;
            }
        }
    };

    async function fetchDocumentMaterials() {
        workspace.innerHTML = `<div class="workspace-placeholder">Fetching materials...</div>`;
        try {
            const cardsRes = await fetch(`${API_URL}/documents/${activeDocumentId}/flashcards`, {
                headers: { "Authorization": `Bearer ${token}` }
            });
            const quizRes = await fetch(`${API_URL}/documents/${activeDocumentId}/quiz`, {
                headers: { "Authorization": `Bearer ${token}` }
            });

            currentFlashcards = await cardsRes.json();
            currentQuizQuestions = await quizRes.json();
            currentCardIndex = 0;
            renderStudyContent();
        } catch (err) {
            workspace.innerHTML = `<div class="workspace-placeholder" style="color:var(--error-red)">Sync error.</div>`;
        }
    }

    function renderStudyContent() {
        if (currentFlashcards.length === 0 && currentQuizQuestions.length === 0) {
            workspace.innerHTML = `<div class="workspace-placeholder">No materials generated yet. Click 'Generate AI Tools'.</div>`;
            return;
        }
        if (activeTab === "flashcards") {
            renderFlashcardDeck();
        } else {
            renderQuizSheet();
        }
    }

    function renderFlashcardDeck() {
        if(currentFlashcards.length === 0) { workspace.innerHTML = `<div class="workspace-placeholder">No flashcards found.</div>`; return; }
        const card = currentFlashcards[currentCardIndex];
        workspace.innerHTML = `
            <span class="card-counter">Card ${currentCardIndex + 1} of ${currentFlashcards.length}</span>
            <div class="flashcard-wrapper" id="flashcard">
                <div class="flashcard-inner">
                    <div class="card-face card-front">${card.front}</div>
                    <div class="card-face card-back">${card.back}</div>
                </div>
            </div>
            <div class="deck-controls">
                <button class="secondary-btn" id="prev-card-btn" ${currentCardIndex === 0 ? 'disabled' : ''}>Prev</button>
                <button class="secondary-btn" id="next-card-btn" ${currentCardIndex === currentFlashcards.length - 1 ? 'disabled' : ''}>Next</button>
            </div>
        `;
        const wrapper = document.getElementById("flashcard");
        wrapper.addEventListener("click", () => { wrapper.classList.toggle("flipped"); });
        document.getElementById("prev-card-btn").addEventListener("click", () => { if(currentCardIndex > 0) { currentCardIndex--; renderFlashcardDeck(); } });
        document.getElementById("next-card-btn").addEventListener("click", () => { if(currentCardIndex < currentFlashcards.length - 1) { currentCardIndex++; renderFlashcardDeck(); } });
    }

    function renderQuizSheet() {
        if(currentQuizQuestions.length === 0) { workspace.innerHTML = `<div class="workspace-placeholder">No quiz questions found.</div>`; return; }
        workspace.innerHTML = `
            <div class="quiz-container">
                ${currentQuizQuestions.map((q, qIdx) => `
                    <div class="quiz-question-block" data-correct="${q.correct_answer_index}">
                        <h4>Q${qIdx + 1}: ${q.question_text}</h4>
                        <div class="quiz-options-list">
                            <div class="option-row" data-idx="0">${q.option_1}</div>
                            <div class="option-row" data-idx="1">${q.option_2}</div>
                            <div class="option-row" data-idx="2">${q.option_3}</div>
                            <div class="option-row" data-idx="3">${q.option_4}</div>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
        document.querySelectorAll(".quiz-question-block").forEach(block => {
            const correctIdx = parseInt(block.getAttribute("data-correct"));
            const options = block.querySelectorAll(".option-row");
            options.forEach(opt => {
                opt.addEventListener("click", () => {
                    const selectedIdx = parseInt(opt.getAttribute("data-idx"));
                    options.forEach(o => o.style.pointerEvents = "none");
                    if (selectedIdx === correctIdx) {
                        opt.classList.add("correct");
                    } else {
                        opt.classList.add("wrong");
                        options[correctIdx].classList.add("correct");
                    }
                });
            });
        });
    }

    function resetWorkspace() {
        currentFlashcards = []; currentQuizQuestions = [];
        workspace.innerHTML = `<p class="workspace-placeholder">Select or generate content for a document on the left to start studying.</p>`;
    }

    loadDocuments();
}