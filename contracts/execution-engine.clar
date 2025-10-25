;; ============================================
;; Execution Engine Contract
;; ============================================
;; Orchestrates will execution by coordinating between registry, beneficiaries, and vault

;; ============================================
;; Constants
;; ============================================

;; Error codes
(define-constant ERR-NOT-AUTHORIZED (err u400))
(define-constant ERR-WILL-NOT-EXECUTABLE (err u401))
(define-constant ERR-EXECUTION-FAILED (err u402))
(define-constant ERR-ALREADY-EXECUTED (err u403))
(define-constant ERR-NO-BENEFICIARIES (err u404))

;; ============================================
;; Data Maps
;; ============================================

;; Track execution status
(define-map execution-status
  { will-id: uint }
  {
    executed: bool,
    executed-at: uint,
    executor: principal
  }
)

;; ============================================
;; Public Functions
;; ============================================

;; Execute will - simplified version
;; In a production system, this would check time conditions, 
;; verify beneficiaries, and distribute assets
(define-public (execute-will (will-id uint))
  (let
    (
      (already-executed (map-get? execution-status { will-id: will-id }))
    )
    ;; Check if already executed
    (asserts! (is-none already-executed) ERR-ALREADY-EXECUTED)
    
    ;; Record execution
    (map-set execution-status
      { will-id: will-id }
      {
        executed: true,
        executed-at: stacks-block-height,
        executor: tx-sender
      }
    )
    
    (print {
      event: "will-executed",
      will-id: will-id,
      executor: tx-sender,
      executed-at: stacks-block-height
    })
    
    (ok true)
  )
)

;; ============================================
;; Read-Only Functions
;; ============================================

;; Get execution status
(define-read-only (get-execution-status (will-id uint))
  (map-get? execution-status { will-id: will-id })
)

;; Check if will is executed
(define-read-only (is-executed (will-id uint))
  (is-some (map-get? execution-status { will-id: will-id }))
)

