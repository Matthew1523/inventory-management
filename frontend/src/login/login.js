

import { supabaseClient } from '../js/supabase.js'

const loginForm = document.querySelector('#login-form')
const loginSection = document.querySelector('#login-section')
const profileSection = document.querySelector('#profile-section')

const message = document.querySelector('#message')
const userEmail = document.querySelector('#user-email')
const profileResult = document.querySelector('#profile-result')

const API_URL = 'http://localhost:3000/api/users'

// LOGIN
loginForm.addEventListener('submit', async (event) => {
    event.preventDefault()

    const email = document.querySelector('#email').value
    const password = document.querySelector('#password').value

    message.textContent = 'A autenticar...'

    const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password
    })

    if (error) {
        message.textContent = error.message
        return
    }

    message.textContent = 'Login realizado com sucesso!'
    window.location.href = '/dashboard'
})

// MOSTRAR PERFIL
function showProfile(user) {
    loginSection.hidden = true
    profileSection.hidden = false

    userEmail.textContent = `Utilizador: ${user.email}`
}

// CONSULTAR PERFIL NO EXPRESS
document.querySelector('#profile-btn').addEventListener('click', async () => {
    message.textContent = 'A consultar perfil...'

    const { data: { session }, error } =
        await supabaseClient.auth.getSession()

    if (error || !session) {
        message.textContent = 'Sessão não encontrada.'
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
            message.textContent = result.message
            return
        }

        profileResult.textContent = JSON.stringify(result, null, 2)
        message.textContent = 'Perfil carregado com sucesso!'

    } catch (error) {
        message.textContent = 'Não foi possível conectar ao servidor.'
        console.error(error)
    }
})

// LOGOUT
document.querySelector('#logout-btn').addEventListener('click', async () => {
    const { error } = await supabaseClient.auth.signOut()

    if (error) {
        message.textContent = error.message
        return
    }

    profileSection.hidden = true
    loginSection.hidden = false

    profileResult.textContent = ''
    message.textContent = 'Sessão encerrada.'
})

// RESTAURAR SESSÃO
async function restoreSession() {
    const { data: { session }, error } =
        await supabaseClient.auth.getSession()

    if (error) {
        message.textContent = error.message
        return
    }

    if (session) {
        showProfile(session.user)
    }
}

restoreSession()
