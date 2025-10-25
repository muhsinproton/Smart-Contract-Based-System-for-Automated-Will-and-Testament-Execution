;; ============================================
;; Asset Vault Contract
;; ============================================
;; Securely manages and locks STX assets for wills until execution

;; ============================================
;; Constants
;; ============================================

;; Error codes
(define-constant ERR-NOT-AUTHORIZED (err u300))
(define-constant ERR-VAULT-NOT-FOUND (err u301))
(define-constant ERR-VAULT-ALREADY-EXISTS (err u302))
(define-constant ERR-INSUFFICIENT-BALANCE (err u303))
(define-constant ERR-VAULT-LOCKED (err u304))
(define-constant ERR-VAULT-NOT-LOCKED (err u305))
(define-constant ERR-TRANSFER-FAILED (err u306))

;; ============================================
;; Data Maps
;; ============================================

;; Main vault storage
(define-map vaults
  { will-id: uint }
  {
    owner: principal,
    balance: uint,
    locked: bool,
    created-at: uint,
    locked-at: (optional uint)
  }
)

;; ============================================
;; Public Functions
;; ============================================

;; Create vault for a will
(define-public (create-vault (will-id uint))
  (let
    (
      (existing-vault (map-get? vaults { will-id: will-id }))
    )
    (asserts! (is-none existing-vault) ERR-VAULT-ALREADY-EXISTS)
    
    (map-set vaults
      { will-id: will-id }
      {
        owner: tx-sender,
        balance: u0,
        locked: false,
        created-at: stacks-block-height,
        locked-at: none
      }
    )
    
    (print { event: "vault-created", will-id: will-id, owner: tx-sender })
    (ok true)
  )
)

;; Deposit STX to vault
(define-public (deposit (will-id uint) (amount uint))
  (let
    (
      (vault-data (unwrap! (map-get? vaults { will-id: will-id }) ERR-VAULT-NOT-FOUND))
      (vault-locked (get locked vault-data))
    )
    (asserts! (is-eq tx-sender (get owner vault-data)) ERR-NOT-AUTHORIZED)
    (asserts! (not vault-locked) ERR-VAULT-LOCKED)
    
    ;; Transfer STX to contract
    (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
    
    ;; Update balance
    (map-set vaults
      { will-id: will-id }
      (merge vault-data { balance: (+ (get balance vault-data) amount) })
    )
    
    (print { event: "deposit", will-id: will-id, amount: amount })
    (ok true)
  )
)

;; Lock vault (no more deposits allowed)
(define-public (lock-vault (will-id uint))
  (let
    (
      (vault-data (unwrap! (map-get? vaults { will-id: will-id }) ERR-VAULT-NOT-FOUND))
    )
    (asserts! (is-eq tx-sender (get owner vault-data)) ERR-NOT-AUTHORIZED)
    (asserts! (not (get locked vault-data)) ERR-VAULT-LOCKED)
    
    (map-set vaults
      { will-id: will-id }
      (merge vault-data {
        locked: true,
        locked-at: (some stacks-block-height)
      })
    )
    
    (print { event: "vault-locked", will-id: will-id })
    (ok true)
  )
)

;; Distribute assets to beneficiary
(define-public (distribute (will-id uint) (beneficiary principal) (amount uint))
  (let
    (
      (vault-data (unwrap! (map-get? vaults { will-id: will-id }) ERR-VAULT-NOT-FOUND))
      (current-balance (get balance vault-data))
    )
    (asserts! (get locked vault-data) ERR-VAULT-NOT-LOCKED)
    (asserts! (>= current-balance amount) ERR-INSUFFICIENT-BALANCE)
    
    ;; Transfer STX from contract to beneficiary
    (try! (as-contract (stx-transfer? amount tx-sender beneficiary)))
    
    ;; Update balance
    (map-set vaults
      { will-id: will-id }
      (merge vault-data { balance: (- current-balance amount) })
    )
    
    (print { event: "distribution", will-id: will-id, beneficiary: beneficiary, amount: amount })
    (ok true)
  )
)

;; ============================================
;; Read-Only Functions
;; ============================================

;; Get vault details
(define-read-only (get-vault (will-id uint))
  (map-get? vaults { will-id: will-id })
)

;; Get vault balance
(define-read-only (get-balance (will-id uint))
  (match (map-get? vaults { will-id: will-id })
    vault-data (ok (get balance vault-data))
    ERR-VAULT-NOT-FOUND
  )
)

;; Check if vault is locked
(define-read-only (is-locked (will-id uint))
  (match (map-get? vaults { will-id: will-id })
    vault-data (ok (get locked vault-data))
    ERR-VAULT-NOT-FOUND
  )
)

