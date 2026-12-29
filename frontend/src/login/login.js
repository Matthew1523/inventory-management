import { supabaseClient } from '../js/supabase.js'

const loginForm = document.querySelector('#login-form')
const loginSubmit = document.querySelector('#login-submit')
const loginSection = document.querySelector('#login-section')
const profileSection = document.querySelector('#profile-section')

const passwordInput = document.querySelector('#password')
const togglePasswordBtn = document.querySelector('#toggle-password')

const message = document.querySelector('#message')
const userEmail = document.querySelector('#user-email')
const profileResult = document.querySelector('#profile-result')

const API_URL = '/api/users'

function setMessage(text, type = '') {
    message.textContent = text
    message.className = type ? `message is-${type}` : 'message'
}

// MOSTRAR / OCULTAR SENHA
if (togglePasswordBtn) {
    togglePasswordBtn.addEventListener('click', () => {
        const show = passwordInput.type === 'password'
        passwordInput.type = show ? 'text' : 'password'
        togglePasswordBtn.textContent = show ? 'Ocultar' : 'Mostrar'
        togglePasswordBtn.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha')
    })
}

// LOGIN
loginForm.addEventListener('submit', async (event) => {
    event.preventDefault()

    const email = document.querySelector('#email').value.trim()
    const password = passwordInput.value

    setMessage('A autenticar...', 'loading')
    loginSubmit.disabled = true
    loginSubmit.textContent = 'Entrando...'

    try {
        const { error } = await supabaseClient.auth.signInWithPassword({
            email,
            password
        })

        if (error) {
            setMessage(error.message, 'error')
            return
        }

        setMessage('Login realizado com sucesso! Redirecionando...', 'success')
        window.location.href = '/dashboard'
    } catch {
        setMessage('Não foi possível conectar ao serviço de autenticação.', 'error')
    } finally {
        loginSubmit.disabled = false
        loginSubmit.textContent = 'Entrar'
    }
})

// MOSTRAR PERFIL
function showProfile(user) {
    loginSection.hidden = true
    profileSection.hidden = false

    userEmail.textContent = `Utilizador: ${user.email}`
}

// CONSULTAR PERFIL NO EXPRESS
document.querySelector('#profile-btn').addEventListener('click', async () => {
    setMessage('A consultar perfil...', 'loading')

    const { data: { session }, error } =
        await supabaseClient.auth.getSession()

    if (error || !session) {
        setMessage('Sessão não encontrada.', 'error')
        return
    }

    try {
        const response = await fetch(`${API_URL}/profile`, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${session.access_token}`
            }
        })

        const result = await response.json()

        if (!response.ok) {
            setMessage(result.message || result.error || 'Erro ao carregar perfil.', 'error')
            return
        }

        profileResult.textContent = JSON.stringify(result, null, 2)
        setMessage('Perfil carregado com sucesso!', 'success')

    } catch (error) {
        setMessage('Não foi possível conectar ao servidor.', 'error')
        console.error(error)
    }
})

// LOGOUT
document.querySelector('#logout-btn').addEventListener('click', async () => {
    const { error } = await supabaseClient.auth.signOut()

    if (error) {
        setMessage(error.message, 'error')
        return
    }

    profileSection.hidden = true
    loginSection.hidden = false

    profileResult.textContent = ''
    setMessage('Sessão encerrada.', 'success')
})

// RESTAURAR SESSÃO
async function restoreSession() {
    const { data: { session }, error } =
        await supabaseClient.auth.getSession()

    if (error) {
        setMessage(error.message, 'error')
        return
    }

    if (session) {
        showProfile(session.user)
    }
}

restoreSession()
