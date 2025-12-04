const wrapper = document.querySelector('.wrapper')
const loginLink = document.querySelector('.login-link')
const registerLink = document.querySelector('.register-link')
const btnPopup = document.querySelectorAll('.btnLogin-popup')
const iconClose = document.querySelector('.icon-close')
const toogleBtn = document.querySelector('.toogle-btn')
const toogleBtnIcon = document.querySelector('.toogle-btn i')
const dropDownMenu = document.querySelector('.dropdown_menu')


toogleBtn.onclick = function() {
    dropDownMenu.classList.toggle('open')
    const isOpen = dropDownMenu.classList.contains('open')

    toogleBtnIcon.classList = isOpen
    ? 'menu-outline'
    : 'close-outline'
}


registerLink.addEventListener('click', ()=> {
    wrapper.classList.add('active')
})

loginLink.addEventListener('click', ()=> {
    wrapper.classList.remove('active')
})


btnPopup.forEach(btnPopup =>{
    btnPopup.addEventListener('click', ()=> {
        wrapper.classList.add('active-popup')
        dropDownMenu.classList.remove('open')
    })
})

iconClose.addEventListener('click', ()=> {
    wrapper.classList.remove('active-popup')
})


