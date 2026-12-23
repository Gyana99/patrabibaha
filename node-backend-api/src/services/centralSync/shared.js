'use strict';

/**
 * What the integration API of ChoiceMarriage (/v1/integration) accepts, table by table: the same
 * column lists as its API reference. Nothing else is ever read for a request, so membership plans,
 * payments, notes and activity of this website cannot be sent by accident.
 *
 *   notEmpty   the API refuses an empty value, so an empty one is left out
 */
const SECTIONS = {
  user_info: {
    key: 'user_id',
    columns: ['user_profileType', 'user_fname', 'user_lname', 'user_dob', 'user_mother_toungh', 'user_marital_status', 'user_child', 'user_privacy'],
    notEmpty: ['user_fname', 'user_lname', 'user_dob', 'user_marital_status', 'user_privacy'],
  },
  user_religion: { key: 'user_ID', columns: ['user_religion', 'user_caste', 'user_subcaste'] },
  user_locations: {
    key: 'user_ID',
    columns: ['user_country', 'user_state', 'user_city', 'user_Permanent_city', 'user_Permanent_state', 'user_Permanent_country', 'user_Permanent_Address', 'user_Address', 'user_current_and_permanent_address_same'],
    notEmpty: ['user_current_and_permanent_address_same'],
  },
  user_family: {
    key: 'user_ID',
    columns: ['user_family_type', 'user_family_value', 'user_family_status', 'user_father_occupation', 'user_mothers_occupation', 'user_father_name', 'user_mother_name',
      'user_no_of_unmarried_brother', 'user_no_of_unmarried_sister', 'user_no_of_married_sister', 'user_no_of_married_brother'],
  },
  user_physical_details: { key: 'user_ID', columns: ['user_height', 'user_weight', 'user_body_type', 'user_complextion', 'user_physical_status'], notEmpty: ['user_height'] },
  user_about: { key: 'user_ID', columns: ['user_about'] },
  user_diet_hobbies: { key: 'user_ID', columns: ['user_drinking', 'user_smoking', 'user_diet', 'user_like'] },
  user_education_occupations: {
    key: 'user_ID',
    columns: ['user_highest_education', 'user_additional_education', 'user_anual_income', 'user_employed_In', 'user_occupation', 'user_occupation_details', 'user_occupation_location', 'user_deg'],
    notEmpty: ['user_highest_education', 'user_anual_income', 'user_employed_In', 'user_occupation', 'user_occupation_details', 'user_occupation_location', 'user_deg'],
  },
  user_horoscope: { key: 'user_id', columns: ['user_horoscope', 'user_mangalik', 'user_dateoftime', 'user_dateofplace', 'user_gotra', 'user_zodiacs', 'user_nakhyatra'], notEmpty: ['user_horoscope', 'user_mangalik'] },
  user_partnerpreference: { key: 'user_ID', columns: ['json_data'], notEmpty: ['json_data'] },
};

/**
 * Documents. Normally only their verification status is sent (`verification` = its field name). The files
 * themselves need CENTRAL_SYNC_SEND_DOCUMENTS, the member's separate consent and this website's verification.
 */
const DOCUMENTS = {
  use_id_upload: { kind: 'idProof', verification: 'idProof', folder: 'idproof', path: 'id-proof', upload: 'ID_PROOF_UPLOAD', approval: 'ID_PROOF_APPROVAL', approved: 'ID_PROOF_APPROVED', rejected: 'ID_PROOF_REJECTED' },
  use_payment_slip_upload: { kind: 'paymentSlip', verification: 'salarySlip', folder: 'paymentslip', path: 'salary-slip', upload: 'SALARY_SLIP_UPLOAD', approval: 'SALARY_SLIP_APPROVAL', approved: 'SALARY_SLIP_APPROVED', rejected: 'SALARY_SLIP_REJECTED' },
  use_horoscope_upload: { kind: 'horoscope', verification: 'horoscope', folder: 'horoscope', path: 'horoscope', upload: 'HOROSCOPE_UPLOAD', approval: 'HOROSCOPE_APPROVAL', approved: 'HOROSCOPE_APPROVED', rejected: 'HOROSCOPE_REJECTED' },
};

module.exports = { SECTIONS, DOCUMENTS };
